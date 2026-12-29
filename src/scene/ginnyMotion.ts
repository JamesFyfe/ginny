import {
  BufferAttribute,
  Color,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three'
import { droneVisual } from '../config/tuning.ts'
import { deployTuning } from '../config/landing.ts'
import { legIds, type BreakPartId } from '../game/craft.ts'
import { bladeBend, legSwing, liftShare, rotorCoast, rotorShake } from '../game/craftMotion.ts'
import type { FlightState } from '../game/flight.ts'
import { approach, stepSpring, type Spring } from '../game/motion.ts'
import { softGlow } from './glow.ts'

/**
 * The motions that make Ginny a machine rather than a model: rotors that bend and lean,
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
  blades: Mesh
  /** Turn from rest that lines the blades up along the craft. */
  along: number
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
  /** Antennas fitted since. */
  whips: readonly Whip[]
  status: StatusLight
  /** How she is packed under Percy in the opening scene (landing.ts). */
  stowed: { fold: number; blades: number }
  /** A bump for the legs to take, m/s. */
  knock: number
}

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
    const rotor = node ? rigRotor(model, node, index === 0 ? 1 : -1) : null
    return rotor ? [rotor] : []
  })
  const legs = legIds.flatMap((id) => {
    const leg = rigLeg(model, id)
    return leg ? [leg] : []
  })
  const stock = stockWhip(model)
  const led = statusLight(stock?.object)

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
    update({ dt, state, rotorSpeed, whips, status, stowed, knock }) {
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
        if (!isBroken(state, rotors[i].id)) poseRotor(rotors[i], turn + rotors[i].along * stowed.blades, shown, state.collective, leanPitch, leanRoll)
      }

      // Legs: stretched when nothing rests on them, squashed as she comes down.
      if (dt > 0) {
        const landed = state.touching && !last.touching
        if (landed && last.y < 0) squash.speed += Math.max(last.y, -3) * tuning.legs.kick
        squash.speed -= knock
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
        leg.node.quaternion.setFromAxisAngle(leg.axis, legSwing(rise, leg.reach) - stowed.fold * deployTuning.fold).multiply(leg.rest)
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
        rotor.blades.morphTargetInfluences?.fill(0)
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

function rigRotor(model: Object3D, node: Object3D, up: number): Rotor | null {
  let blades: Mesh | null = null
  node.traverse((child) => {
    if (child instanceof Mesh && (child.material as Material).name === 'blades') blades = child
  })
  if (!blades) return null
  const mesh = blades as Mesh
  bendable(mesh, up)
  return { id: up > 0 ? 'rotor_upper' : 'rotor_lower', node, rest: node.quaternion.clone(), blades: mesh, along: turnAlong(model, node) }
}

/** The turn about its shaft that lays a rotor's blades along the craft, the short way: either blade may lead. */
function turnAlong(model: Object3D, node: Object3D): number {
  if (!node.parent) return 0
  const toModel = parentTurn(model, node.parent).multiply(node.quaternion)
  const span = new Vector3(0, 0, 1).applyQuaternion(toModel)
  const shaft = new Vector3(1, 0, 0).applyQuaternion(toModel)
  return -Math.atan(span.x / span.z) * Math.sign(shaft.y)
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

function poseRotor(rotor: Rotor, turn: number, speed: number, collective: number, pitch: number, roll: number) {
  // In the body's frame x is up, z is the craft's x (pitch), and y its z (roll).
  leanQ.set(0, -roll / 2, pitch / 2, 1).normalize()
  spinQ.setFromAxisAngle(xAxis, turn)
  rotor.node.quaternion.copy(leanQ).multiply(rotor.rest).multiply(spinQ)
  const pushed = rotor.blades.morphTargetInfluences
  if (pushed) {
    pushed[0] = bladeBend(speed)
    pushed[1] = collective * tuning.blades.pitch
  }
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

/** A small light on the tip of the stock radio antenna, swaying with it. */
function statusLight(mast: Object3D | undefined) {
  const { size, glow, every, blink } = tuning.led
  const tip = mast instanceof Mesh ? tipOf(mast.geometry) : null
  const bulb = new Mesh(ledGeometry, new MeshBasicMaterial({ color: '#000000', toneMapped: false }))
  const halo = new Mesh(ledGeometry, softGlow('#ffffff'))
  bulb.scale.setScalar(size)
  halo.scale.setScalar(glow)
  halo.renderOrder = 3
  for (const mesh of [bulb, halo]) {
    if (!mast || !tip) continue
    mesh.position.copy(tip)
    mast.add(mesh)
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

/** The middle of the top of an antenna, which stands along its own z. */
function tipOf(geometry: BufferGeometry): Vector3 {
  const position = geometry.getAttribute('position')
  let top = Number.NEGATIVE_INFINITY
  for (let i = 0; i < position.count; i += 1) top = Math.max(top, position.getZ(i))
  const tip = new Vector3()
  const point = new Vector3()
  let count = 0
  for (let i = 0; i < position.count; i += 1) {
    point.fromBufferAttribute(position, i)
    if (top - point.z > 0.001) continue
    tip.add(point)
    count += 1
  }
  return tip.divideScalar(count)
}

/** On for `length` from 0, with a soft edge either side. */
function pulse(t: number, length: number): number {
  return Math.max(0, Math.min(1, Math.min(t, length - t) / 0.03))
}
