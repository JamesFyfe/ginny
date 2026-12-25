import {
  Bone,
  BufferAttribute,
  Matrix4,
  Mesh,
  Skeleton,
  SkinnedMesh,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from 'three'
import { roverChassisTuning as tuning, roverTuning } from '../config/rover.ts'
import { roverWheels } from '../config/tuning.ts'
import { smooth, stepServo, type Servo } from '../game/motion.ts'
import { solveRockerBogie, wheelTravelShare, type RockerBogiePose } from '../game/rockerBogie.ts'

/**
 * Percy's running gear. The model has the suspension as one mesh and all six wheels as
 * another, so both are hung on one set of bones at load: a rocker and a bogie each side,
 * the four steering forks, the differential bar across the deck with its two rods, and the
 * wheels. Every vertex follows one bone, so the whole of it draws in a call per material.
 * Bones are in the model's own frame (x left, y up from the wheels' contact, z to the nose).
 */
export type Chassis = {
  sides: { rocker: Bone; bogie: Bone; rod: Bone; pose: RockerBogiePose }[]
  bar: Bone
  wheels: ChassisWheel[]
}

type ChassisWheel = {
  /** The fork for a corner wheel; the middle wheels' does not turn. */
  steer: Bone
  spin: Bone
  servo: Servo
  steers: boolean
  /** To the right of the middle, and ahead of the middle axle, metres. */
  x: number
  fromMiddle: number
  /** Turning in place: the steer angle that rolls it round the rover's centre, and metres it rolls per radian of turn. */
  turnSteer: number
  turnArm: number
  /** Radians rolled so far. */
  rolled: number
}

const { shape, bar } = tuning
/** Where the rods join the bar and the levers. */
const rodHeight = shape.rocker.y + bar.leverHeight

type Part = 'body' | 'bar' | `${'rocker' | 'bogie' | 'rod' | 'front' | 'rear'}-${0 | 1}`

/** Which piece of the suspension a connected lump of the mesh belongs to, from its bounds in the model's frame. */
function partOf(lo: Vector3, hi: Vector3): Part {
  const x = (lo.x + hi.x) / 2
  const y = (lo.y + hi.y) / 2
  const z = (lo.z + hi.z) / 2
  const side = x > 0 ? 0 : 1
  const out = Math.abs(x)
  if (y > 1.1) {
    if (out < 0.5 || z < -0.1) return 'bar'
    return z < 0.19 ? `rod-${side}` : `rocker-${side}`
  }
  // Under each steering motor, the fork that turns with the wheel.
  if (y < 0.66 && z > 0.93) return `front-${side}`
  if (y < 0.66 && z < -0.98) return `rear-${side}`
  // The bogie runs outside the rocker where they meet; behind that it is all bogie.
  if (z < -0.98 || (z < -0.02 && out > 0.865)) return `bogie-${side}`
  return `rocker-${side}`
}

export function rigChassis(root: Object3D): Chassis | null {
  const holder = root.getObjectByName('Wheels_objs')
  const suspension = root.getObjectByName('suspension')
  const body = holder?.parent
  if (!holder || !suspension || !body) return null
  root.updateMatrixWorld(true)

  const bones: Bone[] = []
  const bone = (name: string, parent: Object3D, x: number, y: number, z: number, from?: Object3D) => {
    const made = new Bone()
    made.name = `chassis_${name}`
    made.position.set(x, y, z)
    if (from) made.position.sub(from.position)
    for (let up = from?.parent; up && up !== body; up = up.parent) made.position.sub(up.position)
    parent.add(made)
    bones.push(made)
    return made
  }

  const parts = new Map<Part, Bone>()
  parts.set('body', bone('body', body, 0, 0, 0))
  const barBone = bone('bar', body, 0, rodHeight, bar.z)
  parts.set('bar', barBone)
  const sides = ([0, 1] as const).map((side) => {
    const sign = side === 0 ? 1 : -1
    const rocker = bone(`rocker_${side}`, body, 0, shape.rocker.y, shape.rocker.z)
    const bogie = bone(`bogie_${side}`, rocker, 0, shape.bogie.y, shape.bogie.z, rocker)
    const rod = bone(`rod_${side}`, body, sign * bar.halfWidth, rodHeight, bar.z)
    parts.set(`rocker-${side}`, rocker)
    parts.set(`bogie-${side}`, bogie)
    parts.set(`rod-${side}`, rod)
    return { rocker, bogie, rod, pose: { rocker: 0, bogie: 0, lift: 0 } }
  })

  // The wheels, in roverWheels order. That list has the nose at -z, the model at +z.
  const wheels = roverWheels.map((wheel, index): ChassisWheel => {
    const side = wheel.x < 0 ? 0 : 1
    const steers = Math.abs(wheel.z) > 0.5
    const z = wheel.z < -0.5 ? shape.front : wheel.z > 0.5 ? shape.rear : shape.middle
    const arm = wheel.z < -0.5 ? sides[side].rocker : sides[side].bogie
    const steer = bone(`steer_${index}`, arm, -wheel.x, shape.hubY, z, arm)
    if (steers) parts.set(`${wheel.z < 0 ? 'front' : 'rear'}-${side}`, steer)
    const spin = bone(`wheel_${index}`, steer, -wheel.x, shape.hubY, z, steer)
    return {
      steer,
      spin,
      servo: { at: 0, speed: 0 },
      steers,
      x: wheel.x,
      fromMiddle: z - shape.middle,
      ...turnInPlace(wheel.x, wheel.z, steers),
      rolled: 0,
    }
  })

  body.updateMatrixWorld(true)
  const skeleton = new Skeleton(bones)
  const toBody = new Matrix4().copy(body.matrixWorld).invert()
  const spins = wheels.map((wheel) => bones.indexOf(wheel.spin))
  skin(suspension, skeleton, toBody, (geometry, local) => lumps(geometry, local, (lo, hi) => bones.indexOf(parts.get(partOf(lo, hi))!)))
  skin(holder, skeleton, toBody, (geometry, local) => nearestWheel(geometry, local, spins))
  return { sides, bar: barBone, wheels }
}

/** Puts the meshes under `node` on the skeleton, each vertex on the bone `assign` gives it. */
function skin(node: Object3D, skeleton: Skeleton, toBody: Matrix4, assign: (geometry: BufferGeometry, local: Matrix4) => Uint16Array) {
  const meshes: Mesh[] = []
  node.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child)
  })
  for (const mesh of meshes) {
    const source = mesh.geometry as BufferGeometry
    const which = assign(source, new Matrix4().multiplyMatrices(toBody, mesh.matrixWorld))
    const geometry = source.clone()
    const index = new Uint16Array(which.length * 4)
    const weight = new Float32Array(which.length * 4)
    which.forEach((bone, vertex) => {
      index[vertex * 4] = bone
      weight[vertex * 4] = 1
    })
    geometry.setAttribute('skinIndex', new BufferAttribute(index, 4))
    geometry.setAttribute('skinWeight', new BufferAttribute(weight, 4))
    const skinned = new SkinnedMesh(geometry, mesh.material)
    skinned.name = `${mesh.name}_skinned`
    skinned.position.copy(mesh.position)
    skinned.quaternion.copy(mesh.quaternion)
    skinned.scale.copy(mesh.scale)
    // Its bounds move with the bones; it is a few calls, so always draw it.
    skinned.frustumCulled = false
    mesh.parent?.add(skinned)
    skinned.updateMatrixWorld(true)
    skinned.bind(skeleton, skinned.matrixWorld)
    mesh.removeFromParent()
  }
}

/** Groups a mesh's vertices into connected lumps, and gives each lump's vertices what `pick` says for its bounds. */
function lumps(geometry: BufferGeometry, local: Matrix4, pick: (lo: Vector3, hi: Vector3) => number): Uint16Array {
  const position = geometry.getAttribute('position')
  const count = position.count
  const points = Array.from({ length: count }, (_, i) => new Vector3().fromBufferAttribute(position, i).applyMatrix4(local))
  const parent = Int32Array.from({ length: count }, (_, i) => i)
  const find = (i: number) => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]]
      i = parent[i]
    }
    return i
  }
  // Vertices split for their normals or UVs sit on the same spot: join them first.
  const spots = new Map<number, number>()
  const grid = (value: number) => Math.round((value + 2) * 5000)
  points.forEach((point, i) => {
    const key = (grid(point.x) * 32768 + grid(point.y)) * 32768 + grid(point.z)
    const first = spots.get(key)
    if (first == null) spots.set(key, i)
    else parent[find(i)] = find(first)
  })
  const index = geometry.index
  if (index) {
    for (let t = 0; t + 2 < index.count; t += 3) {
      const a = find(index.getX(t))
      parent[find(index.getX(t + 1))] = a
      parent[find(index.getX(t + 2))] = a
    }
  }
  const bounds = new Map<number, { lo: Vector3; hi: Vector3 }>()
  points.forEach((point, i) => {
    const lump = find(i)
    const box = bounds.get(lump)
    if (!box) bounds.set(lump, { lo: point.clone(), hi: point.clone() })
    else {
      box.lo.min(point)
      box.hi.max(point)
    }
  })
  const picked = new Map([...bounds].map(([lump, box]) => [lump, pick(box.lo, box.hi)]))
  return Uint16Array.from({ length: count }, (_, i) => picked.get(find(i))!)
}

function nearestWheel(geometry: BufferGeometry, local: Matrix4, spins: readonly number[]): Uint16Array {
  const position = geometry.getAttribute('position')
  const point = new Vector3()
  return Uint16Array.from({ length: position.count }, (_, i) => {
    point.fromBufferAttribute(position, i).applyMatrix4(local)
    let best = 0
    let nearest = Number.POSITIVE_INFINITY
    roverWheels.forEach((wheel, index) => {
      const away = (-wheel.x - point.x) ** 2 + (-wheel.z - point.z) ** 2
      if (away >= nearest) return
      nearest = away
      best = index
    })
    return spins[best]
  })
}

/**
 * A wheel at (x, z) in the rover's frame (nose -z) turning the rover about its centre:
 * the steer that lines it up with the circle it rolls round (corner wheels only, within
 * a quarter turn either way), and metres it rolls forward per radian of yaw. A turn of
 * +yaw moves the point (x, z) along (z, -x); the steered wheel rolls along (-sin a, -cos a).
 */
export function turnInPlace(x: number, z: number, steers: boolean): { turnSteer: number; turnArm: number } {
  if (!steers) return { turnSteer: 0, turnArm: x }
  let angle = Math.atan2(-z, x)
  let sign = 1
  if (angle > Math.PI / 2) {
    angle -= Math.PI
    sign = -1
  } else if (angle <= -Math.PI / 2) {
    angle += Math.PI
    sign = -1
  }
  return { turnSteer: angle, turnArm: sign * Math.hypot(x, z) }
}

/** What moves the running gear this frame. */
export type ChassisDrive = {
  /** Metres driven and radians turned in place since the last frame. */
  driven: number
  turned: number
  /** Yaw per metre of the track here, and how far the wheels are over to turning in place, 0..1. */
  curvature: number
  turnBlend: number
  /** Per wheel, in roverWheels order: how far it sits above the body's plane, metres. */
  offsets: number[]
  /** The body's lean, radians, nose up: the wheels stay on the ground as it tips. */
  lean: number
  /** Extra metres each wheel's tread slips this frame (stuck). */
  slip: number[]
}

/** Pose every bone for this frame. */
export function poseChassis(chassis: Chassis, drive: ChassisDrive, dt: number) {
  const { wheels, sides } = chassis
  const blend = smooth(drive.turnBlend)
  // Leaning nose up lifts what is ahead of the middle, so those wheels hang lower by as much.
  const offset = (index: number) => (drive.offsets[index] ?? 0) + roverWheels[index].z * drive.lean
  // roverWheels: middle, rear and front pairs, the model's left (its +x) first.
  for (let side = 0; side < 2; side += 1) {
    const { rocker, bogie, pose } = sides[side]
    solveRockerBogie(shape, offset(4 + side), offset(side), offset(2 + side), pose)
    rocker.position.y = shape.rocker.y + pose.lift
    // Turning about +x drops the nose end, so a lift is a turn the other way.
    rocker.rotation.x = -pose.rocker
    bogie.rotation.x = -(pose.bogie - pose.rocker)
  }
  // The rockers' levers push the bar's ends opposite ways.
  const swing = ((sides[0].pose.rocker - sides[1].pose.rocker) / 2) * bar.leverHeight
  chassis.bar.rotation.y = swing / bar.halfWidth
  sides[0].rod.position.z = bar.z - swing
  sides[1].rod.position.z = bar.z + swing

  for (let index = 0; index < wheels.length; index += 1) {
    const wheel = wheels[index]
    if (wheel.steers) {
      // Corner wheels point along the arc the body follows: atan(distance from the middle axle · curvature).
      const along = Math.atan(wheel.fromMiddle * drive.curvature)
      stepServo(wheel.servo, along + (wheel.turnSteer - along) * blend, tuning.steerSpeed + 2 * drive.turnBlend, tuning.steerAccel + 8 * drive.turnBlend, dt)
      wheel.steer.rotation.y = wheel.servo.at
    }
    // Driven metres, farther on the outside of a bend, plus what it rolled round the centre on turns in place.
    const rolled = drive.driven * wheelTravelShare(wheel.x, wheel.fromMiddle, drive.curvature) + wheel.turnArm * drive.turned + drive.slip[index]
    wheel.rolled = (wheel.rolled + rolled / roverTuning.wheelRadius) % (Math.PI * 2)
    wheel.spin.rotation.x = wheel.rolled
  }
}
