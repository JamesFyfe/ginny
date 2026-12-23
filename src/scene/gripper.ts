import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three'
import { gripperTuning as tuning } from '../config/rover.ts'
import type { GripPose } from '../game/collect.ts'

/**
 * The sample gripper on Percy's turret (gripperTuning): a rod that slides out of the
 * turret to Ginny's sample box, two fingers that close on the sample tube, and the tube
 * itself, drawn back with it. Fitting an upgrade, the fingers hold the new part against
 * Ginny for the welder (welder.ts) instead. Everything lies along the group's +Y, in metres, from the
 * turret's middle; src/game/collect.ts says where it is in the grab.
 */
export type Gripper = {
  group: Group
  rod: Mesh
  head: Group
  fingers: Object3D[]
  tube: Group
  /** The upgrade in its fingers while it is being fitted. */
  part: Mesh
  /** Turret-local: its middle, the way it points when drawn in, and metres per local unit. */
  centre: Vector3
  rest: Vector3
  metres: number
  /** Tip distance from the turret's middle when drawn in, metres. */
  stowed: number
  shown: { reach: number; closed: number; holding: boolean }
}

const steel = new MeshStandardMaterial({ color: '#b4b8bd', metalness: 0.75, roughness: 0.38 })
const dark = new MeshStandardMaterial({ color: '#2d3034', metalness: 0.4, roughness: 0.6 })
const titanium = new MeshStandardMaterial({ color: '#d8c39a', metalness: 0.55, roughness: 0.4 })
const seal = new MeshStandardMaterial({ color: '#8c5a34', metalness: 0.2, roughness: 0.7 })

/** Adds the gripper to `turret`. `exit` is how far the turret's own body reaches along `rest`, metres. */
export function createGripper(turret: Object3D, centre: Vector3, rest: Vector3, metres: number, exit: number): Gripper {
  const group = new Group()
  group.name = 'sample_gripper'
  group.position.copy(centre)
  group.scale.setScalar(1 / metres)

  const rodGeometry = new CylinderGeometry(tuning.rodRadius, tuning.rodRadius, 1, 12)
  rodGeometry.translate(0, 0.5, 0)
  const rod = new Mesh(rodGeometry, steel)
  const head = new Group()
  const palm = new Mesh(new CylinderGeometry(tuning.rodRadius * 2.1, tuning.rodRadius * 1.5, 0.03, 14), dark)
  head.add(palm)
  const fingers = [1, -1].map((side) => {
    const hinge = new Object3D()
    hinge.position.set(side * tuning.tubeRadius * 1.15, 0.012, 0)
    const finger = new Mesh(new BoxGeometry(0.009, tuning.fingerLength, 0.026), steel)
    finger.position.y = tuning.fingerLength / 2
    const pad = new Mesh(new BoxGeometry(0.006, 0.022, 0.028), dark)
    pad.position.set(-side * 0.005, tuning.fingerLength - 0.011, 0)
    hinge.add(finger, pad)
    hinge.userData.side = side
    head.add(hinge)
    return hinge
  })

  // The tube is gripped across its middle, so it stands out either side of the fingers.
  const tube = new Group()
  const body = new Mesh(new CylinderGeometry(tuning.tubeRadius, tuning.tubeRadius, tuning.tubeLength, 16), titanium)
  const cap = new Mesh(new CylinderGeometry(tuning.tubeRadius * 1.12, tuning.tubeRadius * 1.12, 0.018, 16), seal)
  cap.position.y = tuning.tubeLength / 2
  tube.add(body, cap)
  tube.rotation.x = Math.PI / 2
  tube.position.y = tuning.fingerLength - 0.004
  tube.visible = false
  head.add(tube)

  const part = new Mesh(new BoxGeometry(tuning.tubeRadius * 1.9, 0.03, 0.06), dark)
  part.position.y = tuning.fingerLength
  part.visible = false
  head.add(part)

  group.add(rod, head)
  turret.add(group)
  const gripper: Gripper = {
    group,
    rod,
    head,
    fingers,
    tube,
    part,
    centre: centre.clone(),
    rest: rest.clone().normalize(),
    metres,
    stowed: exit + tuning.proud,
    shown: { reach: 0, closed: 0, holding: false },
  }
  place(gripper, gripper.rest, gripper.stowed)
  return gripper
}

const yAxis = new Vector3(0, 1, 0)
const toBox = new Vector3()
const aim = new Vector3()
const swing = new Quaternion()
const none = new Quaternion()

/**
 * Pose the gripper. `pose` is the grab under way, or null: then it draws in, keeping the
 * tube only while `keep` (Percy has it, and the arm is still putting it away). `part`:
 * what it holds is the upgrade being fitted, not a sample tube.
 */
export function animateGripper(gripper: Gripper, turret: Object3D, box: Vector3, pose: GripPose | null, keep: boolean, dt: number, part = false) {
  const shown = gripper.shown
  if (pose) {
    shown.reach = pose.reach
    shown.closed = pose.closed
    shown.holding = pose.holding
  } else {
    shown.reach = Math.max(0, shown.reach - dt / tuning.retractSeconds)
    shown.holding = keep
    shown.closed = keep ? 1 : Math.max(0, shown.closed - dt / tuning.gripSeconds)
  }
  let length = gripper.stowed
  aim.copy(gripper.rest)
  if (shown.reach > 0) {
    // Out, it points straight at the box wherever the turret settled, within its swing.
    turret.worldToLocal(toBox.copy(box)).sub(gripper.centre)
    const away = toBox.length() * gripper.metres
    toBox.normalize()
    const angle = aim.angleTo(toBox)
    const share = shown.reach * Math.min(1, tuning.maxSwing / Math.max(angle, 1e-4))
    aim.applyQuaternion(swing.setFromUnitVectors(gripper.rest, toBox).slerp(none, 1 - share))
    length += (Math.min(tuning.maxReach, Math.max(away, gripper.stowed)) - gripper.stowed) * shown.reach
  }
  place(gripper, aim, length)
  gripper.part.visible = part && shown.holding
  if (part) gripper.tube.visible = false
}

function place(gripper: Gripper, direction: Vector3, length: number) {
  const { shown } = gripper
  gripper.group.quaternion.setFromUnitVectors(yAxis, direction)
  const palm = Math.max(0.01, length - tuning.fingerLength)
  gripper.rod.scale.y = palm
  gripper.head.position.y = palm
  const angle = tuning.openAngle + (tuning.closedAngle - tuning.openAngle) * shown.closed
  for (const finger of gripper.fingers) finger.rotation.z = -finger.userData.side * (angle - 0.12)
  gripper.tube.visible = shown.holding
}
