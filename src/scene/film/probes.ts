import { CylinderGeometry, Group, LatheGeometry, Mesh, Object3D, Quaternion, SphereGeometry, TorusGeometry, Vector2, Vector3, type BufferGeometry, type Material } from 'three'
import { lamp, shell } from './ship.ts'

const up = new Vector3(0, 1, 0)
const reach = new Vector3()
const bend = new Vector3()
const elbowAt = new Vector3()
const wristAt = new Vector3()
const along = new Vector3()

const lathe = (points: readonly (readonly [number, number])[], around = 20) => new LatheGeometry(points.map(([x, y]) => new Vector2(x, y)), around)

/** Stands `object`, modelled up +Y from its origin, on `from` pointing at `to`. */
function span(object: Object3D, from: Vector3, to: Vector3) {
  object.position.copy(from)
  object.quaternion.setFromUnitVectors(up, along.subVectors(to, from).normalize())
}

export type Arm = {
  root: Group
  /** Puts the claw at `tip`, coming in along `aim` (pointing from the wrist to the tip), `open` 0..1. */
  pose: (tip: Vector3, aim: Vector3, open: number) => void
  /** The claw's own frame, for what it holds. */
  claw: Group
}

const segment = 1.7
const hand = 0.26

const made: { bone: BufferGeometry; forearm: BufferGeometry; ball: BufferGeometry; ring: BufferGeometry; palm: BufferGeometry; finger: BufferGeometry; nail: BufferGeometry }[] = []

function shapes() {
  if (made[0]) return made[0]
  const set = {
    bone: lathe([[0.001, 0], [0.075, 0.02], [0.092, 0.12], [0.07, 0.3], [0.058, 0.32], [0.058, 0.36], [0.07, 0.38], [0.062, 0.9], [0.048, 0.93], [0.048, 0.97], [0.06, 1], [0.052, 1.5], [0.062, 1.62], [0.001, segment]]),
    forearm: lathe([[0.001, 0], [0.058, 0.02], [0.074, 0.14], [0.05, 0.42], [0.038, 0.45], [0.038, 0.5], [0.05, 0.53], [0.036, 1.3], [0.045, 1.6], [0.03, 1.68], [0.001, segment]]),
    ball: new SphereGeometry(0.095, 24, 16),
    ring: new TorusGeometry(0.093, 0.012, 10, 36),
    palm: lathe([[0.001, 0], [0.036, 0], [0.05, 0.035], [0.058, 0.08], [0.044, 0.11], [0.03, 0.125], [0.001, 0.128]], 24),
    finger: lathe([[0.001, 0], [0.013, 0.006], [0.016, 0.03], [0.011, 0.095], [0.0135, 0.11], [0.001, 0.118]], 10),
    nail: lathe([[0.001, 0], [0.012, 0.005], [0.012, 0.03], [0.006, 0.08], [0.001, 0.11]], 10),
  }
  made.push(set)
  return set
}

/** A jointed probe that hangs from `base` and ends in a three-fingered claw. */
export function buildArm(base: Vector3, side: Vector3): Arm {
  const s = shapes()
  const metal = shell({ moving: true, fine: 6, pale: 0.35 })
  const dark = shell({ moving: true, fine: 6 })
  const light = lamp(0.35, 2.6, 1.3)
  const root = new Group()
  const mesh = (geometry: BufferGeometry, material: Material, parent: Object3D = root) => {
    const made = new Mesh(geometry, material)
    made.castShadow = true
    made.receiveShadow = true
    parent.add(made)
    return made
  }
  const shoulder = mesh(s.ball, dark)
  shoulder.position.copy(base)
  shoulder.scale.setScalar(1.5)
  const bone = mesh(s.bone, metal), forearm = mesh(s.forearm, metal)
  const elbow = mesh(s.ball, dark), wrist = mesh(s.ball, dark)
  wrist.scale.setScalar(0.5)
  const elbowRing = mesh(s.ring, light)
  elbowRing.castShadow = false
  const claw = new Group()
  root.add(claw)
  mesh(s.palm, metal, claw)
  const eye = mesh(new SphereGeometry(0.02, 16, 10), light, claw)
  eye.position.y = 0.122
  eye.castShadow = false
  const fingers = Array.from({ length: 3 }, (_, k) => {
    const turn = new Group()
    turn.rotation.y = (k / 3) * Math.PI * 2
    const knuckle = new Group()
    knuckle.position.set(0.045, 0.085, 0)
    mesh(s.finger, dark, knuckle)
    const tip = new Group()
    tip.position.y = 0.108
    mesh(s.nail, metal, tip)
    knuckle.add(tip)
    turn.add(knuckle)
    claw.add(turn)
    return { knuckle, tip }
  })
  const pole = side.clone().normalize()
  const facing = new Quaternion()
  return {
    root,
    claw,
    pose(tip, aim, open) {
      wristAt.copy(tip).addScaledVector(aim, -hand)
      reach.subVectors(wristAt, base)
      const far = Math.min(segment * 2 - 0.02, Math.max(0.2, reach.length()))
      reach.normalize()
      // The elbow swings out to its own side, and up out of the light.
      bend.copy(pole).addScaledVector(up, 0.55).addScaledVector(reach, -bend.copy(pole).addScaledVector(up, 0.55).dot(reach)).normalize()
      const lift = Math.sqrt(Math.max(0, segment ** 2 - (far / 2) ** 2))
      elbowAt.copy(base).addScaledVector(reach, far / 2).addScaledVector(bend, lift)
      span(bone, base, elbowAt)
      span(forearm, elbowAt, wristAt)
      elbow.position.copy(elbowAt)
      elbowRing.position.copy(elbowAt)
      elbowRing.quaternion.copy(forearm.quaternion)
      wrist.position.copy(wristAt)
      claw.position.copy(wristAt)
      claw.quaternion.copy(facing.setFromUnitVectors(up, along.copy(aim).normalize()))
      for (const { knuckle, tip: nail } of fingers) {
        knuckle.rotation.z = -0.12 - open * 0.95
        nail.rotation.z = 0.5 + open * 0.5
      }
    },
  }
}

export type Probe = { root: Group; pose: (at: Vector3, spread: number, turn: number, eye: number) => void }

/** The large probe: a stalk of rings with a great lens at the end of it, in a ring of blades. */
export function buildProbe(top: Vector3): Probe {
  const root = new Group()
  const metal = shell({ moving: true, fine: 3.2, pale: 0.3 })
  const dark = shell({ moving: true, fine: 4 })
  const light = lamp(0.3, 2.4, 1.2)
  const add = (geometry: BufferGeometry, material: Material, parent: Object3D = root) => {
    const made = new Mesh(geometry, material)
    parent.add(made)
    return made
  }
  // The head, facing -Y.
  const head = new Group()
  root.add(head)
  add(lathe([[0.001, 0.6], [0.13, 0.58], [0.17, 0.5], [0.15, 0.42], [0.2, 0.36], [0.33, 0.26], [0.37, 0.14], [0.36, 0.04], [0.31, -0.02], [0.27, -0.03], [0.255, 0.0], [0.25, 0.06], [0.2, 0.1], [0.12, 0.13]], 56), metal, head)
  for (const [radius, y, thick] of [[0.375, 0.1, 0.012], [0.285, -0.028, 0.01], [0.16, 0.43, 0.012]] as const) {
    const ring = add(new TorusGeometry(radius, thick, 10, 72), light, head)
    ring.rotation.x = Math.PI / 2
    ring.position.y = y
  }
  // Inside the lens: a dark ball with a burning middle, under an iris of leaves.
  const ball = add(new SphereGeometry(0.2, 40, 24), dark, head)
  ball.position.y = 0.16
  const iris = new Group()
  const leaves: Mesh[] = []
  iris.position.y = -0.005
  head.add(iris)
  for (let k = 0; k < 9; k += 1) {
    const turn = new Group()
    turn.rotation.y = (k / 9) * Math.PI * 2
    const leaf = add(lathe([[0.001, 0], [0.03, 0.02], [0.034, 0.07], [0.014, 0.15], [0.001, 0.17]], 8), metal, turn)
    leaf.scale.z = 0.22
    leaf.position.set(0.25, 0, 0)
    leaf.rotation.z = Math.PI / 2
    leaves.push(leaf)
    iris.add(turn)
  }
  const pupil = add(new SphereGeometry(0.05, 32, 20), lamp(1, 1, 1), head)
  pupil.position.y = -0.035
  const blades = new Group()
  head.add(blades)
  const arms = Array.from({ length: 6 }, (_, k) => {
    const turn = new Group()
    turn.rotation.y = (k / 6) * Math.PI * 2
    const hip = new Group()
    hip.position.set(0.37, 0.16, 0)
    const upper = add(lathe([[0.001, 0], [0.035, 0.015], [0.04, 0.09], [0.024, 0.3], [0.03, 0.34], [0.001, 0.36]], 12), dark, hip)
    upper.scale.z = 0.7
    const knee = new Group()
    knee.position.y = 0.34
    const blade = add(lathe([[0.001, 0], [0.026, 0.012], [0.026, 0.06], [0.015, 0.2], [0.001, 0.42]], 10), metal, knee)
    blade.scale.z = 0.45
    const tip = add(new SphereGeometry(0.011, 10, 8), light, knee)
    tip.position.y = 0.41
    hip.add(knee)
    turn.add(hip)
    blades.add(turn)
    return { hip, knee }
  })
  const joints = Array.from({ length: 13 }, (_, k) => {
    const ring = add(new CylinderGeometry(0.12 - k * 0.001, 0.135, 0.17, 28), k % 2 ? metal : dark)
    return ring
  })
  const base = new Vector3()
  return {
    root,
    pose(at, spread, turn, eye) {
      head.position.copy(at)
      base.copy(at).addScaledVector(up, 0.58)
      // It weaves a little as it looks, so the stalk bends.
      joints.forEach((joint, k) => {
        const t = k / (joints.length - 1)
        joint.position.lerpVectors(base, top, t)
        joint.position.x += Math.sin(t * Math.PI) * 0.16 * Math.sin(turn * 0.7)
        joint.position.z += Math.sin(t * Math.PI) * 0.12 * Math.cos(turn * 0.9)
      })
      blades.rotation.y = turn
      iris.rotation.y = -turn * 0.6
      // The leaves draw back as it wakes.
      for (const leaf of leaves) leaf.scale.y = 1.32 - 0.72 * Math.min(1, eye)
      for (const { hip, knee } of arms) {
        // Folded back along the head, or reaching forward past the lens.
        hip.rotation.z = -Math.PI + 2.75 - spread * 1.7
        knee.rotation.z = -0.25 - spread * 1.05
      }
      const lit = (pupil.material as ReturnType<typeof lamp>).emissive
      lit.setRGB(0.5 * eye, 3.6 * eye, 1.9 * eye)
      pupil.scale.setScalar(0.7 + 0.55 * eye)
    },
  }
}
