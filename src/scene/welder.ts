import { CylinderGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three'
import { welderTuning as tuning } from '../config/rover.ts'

/**
 * The welding torch on Percy's turret (welderTuning), beside the sample gripper: a thin
 * rod that slides out to Ginny while an upgrade is fitted, with a copper nozzle and a
 * tungsten tip. The gripper holds the part; this joins it on. Everything lies along the
 * group's +Y, in metres.
 */
export type Welder = {
  group: Group
  rod: Mesh
  head: Group
  tip: Object3D
  /** Turret-local: where it is mounted, the way it points when drawn in, and metres per local unit. */
  mount: Vector3
  rest: Vector3
  metres: number
  /** Tip distance from the mount when drawn in, metres. */
  stowed: number
  /** How far out it is, 0..1, and the turret-local point it is reaching for. */
  reach: number
  at: Vector3
}

const steel = new MeshStandardMaterial({ color: '#9aa0a6', metalness: 0.75, roughness: 0.4 })
const dark = new MeshStandardMaterial({ color: '#26282b', metalness: 0.3, roughness: 0.65 })
const copper = new MeshStandardMaterial({ color: '#b46a3c', metalness: 0.7, roughness: 0.35 })

/** Adds the torch to `turret`, beside `centre`. `rest` and `exit` are the gripper's (createGripper). */
export function createWelder(turret: Object3D, centre: Vector3, rest: Vector3, metres: number, exit: number): Welder {
  const ahead = rest.clone().normalize()
  const side = new Vector3(0, 1, 0).cross(ahead)
  if (side.lengthSq() < 1e-6) side.set(1, 0, 0)
  const mount = centre.clone().addScaledVector(side.normalize(), tuning.offset / metres)
  const group = new Group()
  group.name = 'welder'
  group.position.copy(mount)
  group.scale.setScalar(1 / metres)

  const rodGeometry = new CylinderGeometry(tuning.rodRadius, tuning.rodRadius, 1, 10)
  rodGeometry.translate(0, 0.5, 0)
  const rod = new Mesh(rodGeometry, steel)
  // Lengths add up to tuning.headLength, tip outermost.
  const head = new Group()
  const grip = new Mesh(new CylinderGeometry(tuning.rodRadius * 2.2, tuning.rodRadius * 2.2, 0.06, 14), dark)
  grip.position.y = 0.03
  const nozzle = new Mesh(new CylinderGeometry(tuning.rodRadius * 0.95, tuning.rodRadius * 1.9, 0.045, 14), copper)
  nozzle.position.y = 0.0825
  const needle = new Mesh(new CylinderGeometry(0.0018, 0.003, 0.02, 8), steel)
  needle.position.y = 0.115
  const tip = new Object3D()
  tip.position.y = tuning.headLength
  head.add(grip, nozzle, needle, tip)

  group.add(rod, head)
  turret.add(group)
  const welder: Welder = { group, rod, head, tip, mount, rest: ahead, metres, stowed: exit + tuning.proud, reach: 0, at: mount.clone().add(ahead) }
  place(welder, ahead, welder.stowed)
  return welder
}

const yAxis = new Vector3(0, 1, 0)
const local = new Vector3()
const aim = new Vector3()
const swing = new Quaternion()
const none = new Quaternion()

/** Poses the torch: out with its tip just off `spot` (world), gliding between spots, or drawing back in with null. */
export function animateWelder(welder: Welder, turret: Object3D, spot: Vector3 | null, dt: number) {
  const step = dt / tuning.extendSeconds
  welder.reach = spot ? Math.min(1, welder.reach + step) : Math.max(0, welder.reach - step)
  if (spot) {
    turret.worldToLocal(local.copy(spot))
    welder.at.lerp(local, 1 - Math.exp(-tuning.glide * dt))
  }
  let length = welder.stowed
  aim.copy(welder.rest)
  if (welder.reach > 0) {
    const out = welder.reach * welder.reach * (3 - 2 * welder.reach)
    local.copy(welder.at).sub(welder.mount)
    const away = local.length() * welder.metres - tuning.standoff
    local.normalize()
    aim.applyQuaternion(swing.setFromUnitVectors(welder.rest, local).slerp(none, 1 - out))
    length += (Math.min(tuning.maxReach, Math.max(away, welder.stowed)) - welder.stowed) * out
  }
  place(welder, aim, length)
}

function place(welder: Welder, direction: Vector3, length: number) {
  welder.group.quaternion.setFromUnitVectors(yAxis, direction)
  const along = Math.max(0.01, length - tuning.headLength)
  welder.rod.scale.y = along
  welder.head.position.y = along
}
