import {
  BufferAttribute,
  Color,
  DoubleSide,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  RingGeometry,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three'
import { MeshBasicNodeMaterial } from 'three/webgpu'
import { atan, float, mix, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl'
import { droneVisual } from '../config/tuning.ts'
import { legIds, type BreakPartId } from '../game/craft.ts'
import { bladeBend, bladeSolid, legSwing, liftShare, rotorBlur, rotorCoast, rotorShake } from '../game/craftMotion.ts'
import type { FlightState } from '../game/flight.ts'
import { approach, stepSpring, type Spring } from '../game/motion.ts'
import { softGlow } from './glow.ts'
import { particleLight } from './particlePool.ts'

/**
 * The motions that make Ginny a machine rather than a model: rotors that bend, lean and blur,
 * legs that give, a frame that shakes as the rotors run up, whip antennas that sway, and a
 * status light. All of it is drawing only: the flight model never reads it.
 *
 * The model's body lies on its side in its file, so its x is up, its y is Ginny's right-hand
 * z and its z her x. "Craft frame" below means the model's own: x right, y up, -z ahead.
 */
const tuning = droneVisual.motion
const radius = droneVisual.rotorRadius

export type StatusLight = 'ready' | 'charging' | 'low' | 'flying'

type Rotor = {
  id: BreakPartId
  node: Object3D
  rest: Quaternion
  /** The file scales its rotors up inside a small body. */
  scale: number
  /** Its own x points up (1) or down (-1): the lower rotor is upside down, so the same turn spins it the other way. */
  up: number
  blades: Mesh
  /** The blades' material as loaded. */
  own: Mesh['material']
  disc: Mesh
  smear: { value: number }
  amount: { value: number }
  light: { value: number }
  bend: { value: number }
}

type Leg = { id: BreakPartId; node: Object3D; rest: Quaternion; axis: Vector3; reach: number }

/** An antenna that sways about its foot. */
export type Whip = { object: Object3D; at: Vector3; rest: Quaternion; foot: Vector3; toParent: Quaternion }

export type GinnyMotion = {
  update: (input: MotionInput) => void
  /** Put every part back where the file has it. */
  dispose: () => void
}

export type MotionInput = {
  dt: number
  state: FlightState
  /** The flight model's rotor speed, 0..1. */
  rotorSpeed: number
  /** How much longer than stock the blades are. */
  span: number
  /** Antennas fitted since. */
  whips: readonly Whip[]
  status: StatusLight
}

const discGeometry = new RingGeometry(0.07, radius, 56, 4).rotateY(Math.PI / 2)
const ledGeometry = new SphereGeometry(1, 12, 9)

const ledColours: Record<StatusLight, Color> = {
  ready: new Color(0.25, 1.6, 0.55),
  charging: new Color(1.7, 0.85, 0.15),
  low: new Color(2, 0.18, 0.1),
  flying: new Color(1.5, 1.6, 1.8),
}

export function createGinnyMotion(model: Object3D, upper: Object3D | undefined, lower: Object3D | undefined): GinnyMotion {
  model.updateMatrixWorld(true)
  const rotors = [upper, lower].flatMap((node, index) => {
    const rotor = node ? rigRotor(node, index === 0 ? 1 : -1) : null
    return rotor ? [rotor] : []
  })
  const legs = legIds.flatMap((id) => {
    const leg = rigLeg(model, id)
    return leg ? [leg] : []
  })
  const stock = stockWhip(model)
  const led = statusLight(model)

  const squash: Spring = { at: 0, speed: 0 }
  const swayX: Spring = { at: 0, speed: 0 }
  const swayZ: Spring = { at: 0, speed: 0 }
  const last = { x: 0, y: 0, z: 0, touching: true }
  let shown = 0
  let turn = 0
  let leanPitch = 0
  let leanRoll = 0
  let clock = 0

  return {
    update({ dt, state, rotorSpeed, span, whips, status }) {
      const speed = state.crashed ? 0 : rotorSpeed
      // In a crash they hit something: they stop in a turn or two, not at once.
      shown = state.crashed ? shown * (1 - approach(tuning.coast.struck, dt)) : rotorCoast(shown, speed, dt)
      turn = (turn + shown * droneVisual.spin * dt) % (Math.PI * 2)
      clock += dt

      // The discs tip the way the stick asks before the craft follows.
      const settle = approach(tuning.disc.rate, dt)
      const steering = Math.min(1, speed * 3)
      leanPitch += (state.pitchCommand * tuning.disc.lean * steering - leanPitch) * settle
      leanRoll += (state.rollCommand * tuning.disc.lean * steering - leanRoll) * settle
      for (let i = 0; i < rotors.length; i += 1) {
        const whole = !isBroken(state, rotors[i].id)
        if (whole) poseRotor(rotors[i], turn, shown, state.collective, leanPitch, leanRoll, span)
        // A rotor that has come off is slowing down with the rest: solid blades again, not a ghost of them.
        else (rotors[i].blades.material as Material).opacity = bladeSolid(state.crashed ? shown : 0)
        rotors[i].disc.visible = whole && rotors[i].amount.value > 0.005
      }

      // Legs: stretched when nothing rests on them, squashed as she comes down.
      if (dt > 0) {
        const landed = state.touching && !last.touching
        if (landed && last.y < 0) squash.speed += Math.max(last.y, -3) * tuning.legs.kick
        const hang = tuning.legs.hang * (state.airborne ? 1 : liftShare(speed))
        stepSpring(squash, hang, tuning.legs.rate, tuning.legs.damping, dt)
        if (squash.at < -tuning.legs.most) {
          squash.at = -tuning.legs.most
          squash.speed = Math.max(0, squash.speed)
        }
      }
      const rise = state.crashed ? 0 : squash.at
      for (const leg of legs) {
        if (isBroken(state, leg.id)) continue
        leg.node.quaternion.setFromAxisAngle(leg.axis, legSwing(rise, leg.reach)).multiply(leg.rest)
      }

      // The shake, twice a turn, mostly while she stands on the ground.
      const shake = state.crashed ? 0 : rotorShake(shown) * (state.airborne ? 0.2 : 1)
      const beat = turn * 2
      model.position.set(Math.sin(beat) * shake * tuning.shake.metres, rise, Math.cos(beat) * shake * tuning.shake.metres)
      model.rotation.set(Math.cos(beat) * shake * tuning.shake.tilt, 0, Math.sin(beat) * shake * tuning.shake.tilt)

      // Antennas lag behind every push, trail in the air stream, and tremble with the frame.
      if (dt > 0) {
        const { push, rate, damping, most } = tuning.whip
        const cos = Math.cos(state.yaw)
        const sin = Math.sin(state.yaw)
        const kick = push * rate * rate
        const { x, z } = state.velocity
        const dx = clampTo(x - last.x, 0.6)
        const dz = clampTo(z - last.z, 0.6)
        const bump = clampTo(state.velocity.y - last.y, 0.6) * 0.4
        swayX.speed -= (dx * cos - dz * sin) * kick
        swayZ.speed -= (dx * sin + dz * cos + bump) * kick
        const tremble = shake * tuning.whip.shake
        stepSpring(swayX, clampTo(-(x * cos - z * sin) * 0.006, 0.1) + Math.sin(turn * 3) * tremble, rate, damping, dt)
        stepSpring(swayZ, clampTo(-(x * sin + z * cos) * 0.006, 0.1) + Math.cos(turn * 3) * tremble, rate, damping, dt)
        swayX.at = clampTo(swayX.at, most)
        swayZ.at = clampTo(swayZ.at, most)
        last.x = x
        last.y = state.velocity.y
        last.z = z
      }
      if (stock) poseWhip(stock, swayX.at, swayZ.at)
      for (const whip of whips) poseWhip(whip, swayX.at, swayZ.at)
      last.touching = state.touching

      led.show(state.crashed ? null : status, clock)
    },
    dispose() {
      for (const rotor of rotors) {
        rotor.node.quaternion.copy(rotor.rest)
        rotor.blades.material = rotor.own
        rotor.blades.morphTargetInfluences?.fill(0)
        rotor.disc.removeFromParent()
        ;(rotor.disc.material as Material).dispose()
      }
      for (const leg of legs) leg.node.quaternion.copy(leg.rest)
      if (stock) poseWhip(stock, 0, 0)
      led.dispose()
      model.position.set(0, 0, 0)
      model.rotation.set(0, 0, 0)
    },
  }
}

function isBroken(state: FlightState, id: BreakPartId): boolean {
  for (const piece of state.damage.debris) if (piece.part === id) return true
  return false
}

function clampTo(value: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, value))
}

// ---------------------------------------------------------------------------
// Rotors

function rigRotor(node: Object3D, up: number): Rotor | null {
  let blades: Mesh | null = null
  node.traverse((child) => {
    if (child instanceof Mesh && (child.userData.own ?? child.material as Material).name === 'blades') blades = child
  })
  if (!blades) return null
  const mesh = blades as Mesh
  bendable(mesh, up)
  // A copy of its own that can fade: see-through from the start, since switching costs a new shader mid-flight.
  const own = (mesh.userData.own ??= mesh.material) as Material
  const faded = own.clone()
  faded.transparent = true
  faded.forceSinglePass = true
  mesh.material = faded

  const smear = uniform(0)
  const amount = uniform(0)
  const light = uniform(1)
  const bend = uniform(0)
  const material = new MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: DoubleSide })
  material.forceSinglePass = true
  // The two blades lie along z and sweep from y toward z. How far behind the nearer one is this point, radians?
  const far = positionLocal.yz.length().div(radius)
  const behind = float(Math.PI / 2).sub(atan(positionLocal.z, positionLocal.y)).add(Math.PI * 2).mod(Math.PI)
  const fan = float(1).sub(smoothstep(smear.mul(0.5), smear.mul(1.25), behind))
  // Blades cover less of the circle the farther out they are, and narrow at the tip.
  const cover = mix(1, 0.42, far).mul(smoothstep(0.14, 0.32, far)).mul(float(1).sub(smoothstep(0.93, 1, far)))
  material.colorNode = vec3(0.1, 0.076, 0.06).mul(light)
  material.opacityNode = mix(0.42, 1, fan).mul(cover).mul(amount)
  material.positionNode = positionLocal.add(vec3(far.mul(far).mul(bend).mul(up), 0, 0))
  const disc = new Mesh(discGeometry, material)
  disc.name = 'rotor_blur'
  disc.renderOrder = 1
  disc.position.copy(node.position)
  // Level with the blades, which sit a little off the rotor's own origin.
  disc.userData.lift = -0.036 * up
  disc.frustumCulled = false
  disc.visible = false
  node.parent?.add(disc)
  return { id: up > 0 ? 'rotor_upper' : 'rotor_lower', node, rest: node.quaternion.clone(), scale: node.scale.x, up, blades: mesh, own, disc, smear, amount, light, bend }
}

/** Two shapes the blades can be pushed toward: tips bent up a metre, and turned a radian about their length. Scaled down in use. */
function bendable(mesh: Mesh, up: number) {
  const geometry = mesh.geometry as BufferGeometry
  if (!geometry.morphAttributes.position) {
    const position = geometry.getAttribute('position')
    const flap = new Float32Array(position.count * 3)
    const pitch = new Float32Array(position.count * 3)
    const axis = 0.036 * -up
    for (let i = 0; i < position.count; i += 1) {
      const z = position.getZ(i)
      const out = Math.max(0, (Math.abs(z) - 0.08) / (radius - 0.08))
      flap[i * 3] = up * out * out
      // Each blade's leading edge is on the other side, so they turn opposite ways.
      const share = Math.min(1, Math.max(0, (Math.abs(z) - 0.06) / 0.05)) * Math.sign(z) * -up
      pitch[i * 3] = position.getY(i) * share
      pitch[i * 3 + 1] = -(position.getX(i) - axis) * share
    }
    geometry.morphAttributes.position = [new BufferAttribute(flap, 3), new BufferAttribute(pitch, 3)]
    geometry.morphTargetsRelative = true
  }
  mesh.updateMorphTargets()
}

const spinQ = new Quaternion()
const leanQ = new Quaternion()
const xAxis = new Vector3(1, 0, 0)

function poseRotor(rotor: Rotor, turn: number, speed: number, collective: number, pitch: number, roll: number, span: number) {
  // In the body's frame x is up, z is the craft's x (pitch), and y its z (roll).
  leanQ.set(0, -roll / 2, pitch / 2, 1).normalize()
  spinQ.setFromAxisAngle(xAxis, turn)
  rotor.node.quaternion.copy(leanQ).multiply(rotor.rest).multiply(spinQ)
  const bend = bladeBend(speed)
  const pushed = rotor.blades.morphTargetInfluences
  if (pushed) {
    pushed[0] = bend
    pushed[1] = collective * tuning.blades.pitch
  }
  ;(rotor.blades.material as Material).opacity = bladeSolid(speed)
  const { disc } = rotor
  disc.quaternion.copy(rotor.node.quaternion)
  disc.position.copy(rotor.node.position)
  disc.translateX((disc.userData.lift as number) * rotor.scale)
  disc.scale.set(rotor.scale, rotor.scale * span, rotor.scale * span)
  rotor.amount.value = rotorBlur(speed) * tuning.blur.opacity
  rotor.smear.value = Math.max(0.05, speed * droneVisual.spin * tuning.blur.exposure)
  rotor.light.value = particleLight.value
  rotor.bend.value = bend
}

// ---------------------------------------------------------------------------
// Legs and antennas

function rigLeg(model: Object3D, id: BreakPartId): Leg | null {
  const node = model.getObjectByName(id)
  const parent = node?.parent
  if (!node || !parent) return null
  const toModel = new Matrix4()
  const inverse = new Matrix4().copy(model.matrixWorld).invert()
  const point = new Vector3()
  const foot = new Vector3(0, Number.POSITIVE_INFINITY, 0)
  node.traverse((child) => {
    if (!(child instanceof Mesh)) return
    const position = child.geometry.getAttribute('position')
    toModel.multiplyMatrices(inverse, child.matrixWorld)
    for (let i = 0; i < position.count; i += 1) {
      point.fromBufferAttribute(position, i).applyMatrix4(toModel)
      if (point.y < foot.y) foot.copy(point)
    }
  })
  const hip = new Vector3().setFromMatrixPosition(toModel.multiplyMatrices(inverse, node.matrixWorld))
  const out = foot.sub(hip).setY(0)
  const reach = out.length()
  if (!(reach > 0.01)) return null
  // Turning about this lowers the foot. It is level in the craft's frame; the leg hangs in the body's.
  const axis = new Vector3(0, 1, 0).cross(out.normalize()).applyQuaternion(parentTurn(model, parent).invert())
  return { id, node, rest: node.quaternion.clone(), axis, reach }
}

/** How `parent`'s frame is turned in the craft's. */
function parentTurn(model: Object3D, parent: Object3D): Quaternion {
  const relative = new Matrix4().copy(model.matrixWorld).invert().multiply(parent.matrixWorld)
  const turn = new Quaternion()
  relative.decompose(new Vector3(), turn, new Vector3())
  return turn
}

/** An antenna standing on `foot`, in its parent's frame. */
export function rigWhip(model: Object3D, object: Object3D, foot: Vector3): Whip | null {
  if (!object.parent) return null
  return { object, foot, at: object.position.clone(), rest: object.quaternion.clone(), toParent: parentTurn(model, object.parent).invert() }
}

/** The little radio antenna on the stock panel: the panel's one aluminium piece. */
function stockWhip(model: Object3D): Whip | null {
  let found: Mesh | null = null
  model.getObjectByName('solar_panel')?.traverse((child) => {
    if (child instanceof Mesh && (child.material as Material).name === 'aluminum') found = child
  })
  if (!found) return null
  const mesh = found as Mesh
  mesh.geometry.computeBoundingBox()
  const box = mesh.geometry.boundingBox!
  return rigWhip(model, mesh, new Vector3((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, box.min.z))
}

const tiltQ = new Quaternion()
const tiltAxis = new Vector3()

/** Lean a whip toward the craft's +x and +z by these angles, radians. */
function poseWhip(whip: Whip, x: number, z: number) {
  const angle = Math.hypot(x, z)
  if (angle < 1e-5) {
    whip.object.position.copy(whip.at)
    whip.object.quaternion.copy(whip.rest)
    return
  }
  // Up leaning toward (x, z) turns about up × that way.
  tiltAxis.set(z / angle, 0, -x / angle).applyQuaternion(whip.toParent)
  tiltQ.setFromAxisAngle(tiltAxis, angle)
  whip.object.quaternion.copy(tiltQ).multiply(whip.rest)
  whip.object.position.copy(whip.at).sub(whip.foot).applyQuaternion(tiltQ).add(whip.foot)
}

// ---------------------------------------------------------------------------
// Status light

/** A small light on the back edge of the solar panel, where the chase camera sees it. */
function statusLight(model: Object3D) {
  const { size, glow, every, blink } = tuning.led
  const anchor = model.getObjectByName('attach_solar')
  const bulb = new Mesh(ledGeometry, new MeshBasicMaterial({ color: '#000000', toneMapped: false }))
  const halo = new Mesh(ledGeometry, softGlow('#ffffff'))
  bulb.scale.setScalar(size)
  halo.scale.setScalar(glow)
  halo.renderOrder = 3
  for (const mesh of [bulb, halo]) {
    mesh.position.set(0.025, 0.004, 0.076)
    anchor?.add(mesh)
  }
  const core = bulb.material as MeshBasicMaterial
  const around = halo.material
  return {
    show(status: StatusLight | null, clock: number) {
      let lit = 0
      if (status === 'charging') lit = 0.25 + 0.75 * (0.5 - 0.5 * Math.cos(clock * 2.2))
      else if (status === 'low') lit = pulse(clock % 0.9, blink)
      else if (status === 'flying') lit = Math.max(pulse(clock % 1.2, blink * 0.6), pulse((clock % 1.2) - 0.2, blink * 0.6))
      else if (status === 'ready') lit = pulse(clock % every, blink)
      halo.visible = lit > 0.01
      if (status) {
        core.color.copy(ledColours[status]).multiplyScalar(0.012 + lit)
        around.color.copy(ledColours[status])
      } else core.color.setScalar(0.02)
      around.opacity = lit * 0.7
    },
    dispose() {
      for (const mesh of [bulb, halo]) {
        mesh.removeFromParent()
        ;(mesh.material as Material).dispose()
      }
    },
  }
}

/** On for `length` from 0, with a soft edge either side. */
function pulse(t: number, length: number): number {
  return Math.max(0, Math.min(1, Math.min(t, length - t) / 0.03))
}
