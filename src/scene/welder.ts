import { BoxGeometry, CylinderGeometry, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, Quaternion, SphereGeometry, Vector3 } from 'three'
import { welderTuning as tuning } from '../config/rover.ts'

/**
 * The welding torch on Percy's turret (welderTuning), on a bracket to one side of the sample
 * gripper. A boom slides out beside the gripper's rod, and a head hinged at its end bends in
 * to the part, with a copper nozzle and a tungsten tip. The gripper holds the part; this
 * joins it on. The group is in metres, with the turret's own axes, from the mount.
 */
export type Welder = {
  group: Group
  rod: Mesh
  /** The bend at the boom's end; everything on it lies along +Y. */
  head: Group
  tip: Object3D
  /** Turret-local: where it is mounted, the way it points when drawn in, the way from the gripper to it, and metres per local unit. */
  mount: Vector3
  rest: Vector3
  side: Vector3
  metres: number
  /** Boom length when drawn in, metres. */
  stowed: number
  /** How far out it is, 0..1, and the turret-local point it is reaching for. */
  reach: number
  at: Vector3
}

const steel = new MeshStandardMaterial({ color: '#9aa0a6', metalness: 0.75, roughness: 0.4 })
const dark = new MeshStandardMaterial({ color: '#26282b', metalness: 0.3, roughness: 0.65 })
const copper = new MeshStandardMaterial({ color: '#b46a3c', metalness: 0.7, roughness: 0.35 })

/** The head's length: bend to tip, straight across the two legs of the bend. */
const headLength = Math.hypot(tuning.elbow.side, tuning.elbow.back) - tuning.standoff
/** Nozzle and needle at its end. */
const nozzleLength = 0.045
const needleLength = 0.018

/** Adds the torch to `turret`, beside `centre`. `rest` and `exit` are the gripper's (createGripper). */
export function createWelder(turret: Object3D, centre: Vector3, rest: Vector3, metres: number, exit: number): Welder {
  const ahead = rest.clone().normalize()
  const side = new Vector3(0, 1, 0).cross(ahead)
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
  side.normalize()
  const mount = centre.clone().addScaledVector(side, tuning.offset / metres)
  const group = new Group()
  group.name = 'welder'
  group.position.copy(mount)
  group.scale.setScalar(1 / metres)

  // The bracket back to the turret, and the sleeve the boom slides in.
  const bracket = new Mesh(new BoxGeometry(0.03, tuning.offset, 0.045), dark)
  bracket.quaternion.setFromUnitVectors(yAxis, side)
  bracket.position.copy(side).multiplyScalar(-tuning.offset / 2)
  const sleeve = new Mesh(new CylinderGeometry(tuning.rodRadius * 2.4, tuning.rodRadius * 2.4, 0.11, 16), dark)
  sleeve.quaternion.setFromUnitVectors(yAxis, ahead)

  const rodGeometry = new CylinderGeometry(tuning.rodRadius, tuning.rodRadius, 1, 12)
  rodGeometry.translate(0, 0.5, 0)
  const rod = new Mesh(rodGeometry, steel)
  const head = new Group()
  const bend = new Mesh(new SphereGeometry(tuning.rodRadius * 1.7, 16, 12), dark)
  const neckLength = headLength - nozzleLength - needleLength
  const neck = new Mesh(new CylinderGeometry(tuning.rodRadius * 0.8, tuning.rodRadius * 0.8, neckLength, 12), steel)
  neck.position.y = neckLength / 2
  const grip = new Mesh(new CylinderGeometry(tuning.rodRadius * 1.5, tuning.rodRadius * 1.5, neckLength * 0.45, 14), dark)
  grip.position.y = neckLength * 0.72
  const nozzle = new Mesh(new CylinderGeometry(tuning.rodRadius * 0.7, tuning.rodRadius * 1.35, nozzleLength, 16), copper)
  nozzle.position.y = neckLength + nozzleLength / 2
  const needle = new Mesh(new CylinderGeometry(0.0012, 0.0024, needleLength, 8), steel)
  needle.position.y = headLength - needleLength / 2
  const tip = new Object3D()
  tip.position.y = headLength
  head.add(bend, neck, grip, nozzle, needle, tip)

  group.add(bracket, sleeve, rod, head)
  turret.add(group)
  const stowed = Math.max(0.02, exit + tuning.proud - headLength)
  const welder: Welder = { group, rod, head, tip, mount, rest: ahead, side, metres, stowed, reach: 0, at: mount.clone().add(ahead) }
  place(welder, ahead, stowed, ahead)
  return welder
}

const yAxis = new Vector3(0, 1, 0)
const local = new Vector3()
const line = new Vector3()
const across = new Vector3()
const elbow = new Vector3()
const boom = new Vector3()
const nose = new Vector3()
const swing = new Quaternion()
const none = new Quaternion()
const turretInverse = new Matrix4()

/**
 * The gripper's line to `hold` and the torch's side of it, in the world: weld spots are
 * measured along these. `ahead`, `side` and `upward` are unit. `level` keeps all three square
 * with the ground, for working on top of her panel.
 */
export function weldFrame(welder: Welder, turret: Object3D, hold: Vector3, level: boolean, ahead: Vector3, side: Vector3, upward: Vector3) {
  local.copy(welder.mount).addScaledVector(welder.side, -tuning.offset / welder.metres).applyMatrix4(turret.matrixWorld)
  ahead.copy(hold).sub(local).normalize()
  side.copy(welder.side).transformDirection(turret.matrixWorld)
  if (level) {
    ahead.setY(0).normalize()
    side.setY(0)
  }
  side.addScaledVector(ahead, -side.dot(ahead)).normalize()
  upward.crossVectors(side, ahead)
  if (upward.y < 0) upward.negate()
}

/** Poses the torch: out with its tip just off `spot`, the head coming in from the `from` side (both world), gliding between spots, or drawing back in with null. */
export function animateWelder(welder: Welder, turret: Object3D, spot: Vector3 | null, from: Vector3, dt: number) {
  const step = dt / tuning.extendSeconds
  if (spot) {
    turret.worldToLocal(local.copy(spot))
    if (welder.reach === 0) welder.at.copy(local)
    else welder.at.lerp(local, 1 - Math.exp(-tuning.glide * dt))
  }
  welder.reach = spot ? Math.min(1, welder.reach + step) : Math.max(0, welder.reach - step)
  if (welder.reach <= 0) {
    place(welder, welder.rest, welder.stowed, welder.rest)
    return
  }
  const out = welder.reach * welder.reach * (3 - 2 * welder.reach)
  // From the mount, in metres. The bend stands back from the weld and out to the torch's side.
  local.copy(welder.at).sub(welder.mount).multiplyScalar(welder.metres)
  line.copy(local).addScaledVector(welder.side, tuning.offset).normalize()
  across.copy(from).transformDirection(turretInverse.copy(turret.matrixWorld).invert())
  across.addScaledVector(line, -across.dot(line)).normalize()
  elbow.copy(local).addScaledVector(across, tuning.elbow.side).addScaledVector(line, -tuning.elbow.back)
  const length = Math.min(tuning.maxReach, Math.max(welder.stowed, elbow.length()))
  boom.copy(elbow).normalize()
  boom.copy(welder.rest).applyQuaternion(swing.setFromUnitVectors(welder.rest, elbow.normalize()).slerp(none, 1 - out))
  // It only bends in near the end of its run, once it is past the gripper's hand.
  const bent = Math.max(0, out * 2 - 1)
  nose.copy(across).multiplyScalar(-tuning.elbow.side).addScaledVector(line, tuning.elbow.back).normalize()
  swing.setFromUnitVectors(boom, nose).slerp(none, 1 - bent)
  nose.copy(boom).applyQuaternion(swing)
  place(welder, boom, welder.stowed + (length - welder.stowed) * out, nose)
}

function place(welder: Welder, direction: Vector3, length: number, nose: Vector3) {
  welder.rod.quaternion.setFromUnitVectors(yAxis, direction)
  welder.rod.scale.y = length
  welder.head.position.copy(direction).multiplyScalar(length)
  welder.head.quaternion.setFromUnitVectors(yAxis, nose)
}
