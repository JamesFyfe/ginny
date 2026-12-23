import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo } from 'react'
import {
  AdditiveBlending,
  Box3,
  BufferGeometry,
  CircleGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PropertyBinding,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferAttribute,
  type Material,
} from 'three'
import { armJoints, modelFiles, modelUrl } from '../config/models.ts'
import { useFlightHud } from './hud.ts'
import { particleTuning } from '../config/particles.ts'
import {
  cleanTiming,
  gripperTuning,
  installTuning,
  roverArmTuning,
  roverLedTuning,
  roverMastTuning,
  roverPadTuning,
  roverTuning,
  type InstallArea,
  type RoverScienceKind,
} from '../config/rover.ts'
import { roverWheels, terrainTuning } from '../config/tuning.ts'
import { armPenetration, type ArmObstacles, type Capsule } from '../game/armClearance.ts'
import { roverActivity } from '../game/rover.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'
import { emitCount, emitParticle } from './particlePool.ts'
import type { UpgradePart } from '../game/upgrades.ts'
import { animateGripper, createGripper, type Gripper } from './gripper.ts'
import { animateWelder, createWelder, type Welder } from './welder.ts'
import { cleaningElapsed, handOverGrip, installing, markArmReached, roverLive, roverTaskHeld } from './roverRig.ts'
import { animateChargeArm, createChargeArm, type ChargeArm } from './chargeArm.ts'
import { animateDeckPad, fitDeckPad, type DeckPad } from './deckPad.ts'
import { markCraftShadows } from './craftShadows.ts'

const perseveranceUrl = modelUrl(modelFiles.perseverance)
const deckPadUrl = modelUrl(modelFiles.deckPad)
useGLTF.preload(perseveranceUrl)
useGLTF.preload(deckPadUrl)

/**
 * Percy. The model's six wheels come as one mesh, so they are split per wheel
 * at load to spin, steer and ride over rocks. The arm is posed by a small IK:
 * stowed while driving, down on the rock at a science stop, reaching for
 * Ginny's panel when it blows the dust off, and holding a new part on Ginny
 * with its gripper while its welder joins it on. The mast is stood up at load; its head
 * watches Ginny when she is close and glances round the plain otherwise, and the
 * high-gain antenna re-points now and then. Ginny lands on the pad on its rear deck
 * (deckPad.ts), which folds away while she is far off; the arm reaches back to her there.
 */
export function Rover() {
  const { scene } = useGLTF(perseveranceUrl)
  const { scene: padParts } = useGLTF(deckPadUrl)
  const world = useThree((state) => state.scene)
  const rig = useMemo(() => rigFor(scene, padParts), [scene, padParts])
  useLayoutEffect(() => {
    markCraftShadows(scene)
  }, [scene, rig])
  // The weld glow and LEDs live in world space, outside the rover's moving group.
  useEffect(() => {
    world.add(installFx.group, ledFx.group)
    return () => {
      world.remove(installFx.group, ledFx.group)
    }
  }, [world])
  useFrame((state, dt) => {
    // The menu freezes the arm with everything else.
    if (useFlightHud.getState().paused) return
    animate(rig, Math.min(Math.max(dt, 0), 0.1), state.clock.elapsedTime)
  })
  return <primitive object={scene} />
}

/* The welder's arc. Shared, since there is one Percy. */

const installFx = (() => {
  const group = new Group()
  group.name = 'install_fx'
  const glow = new Mesh(
    new SphereGeometry(1, 12, 8),
    new MeshBasicMaterial({ color: '#d8e6ff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false }),
  )
  glow.visible = false
  glow.renderOrder = 3
  group.add(glow)
  return { group, glow }
})()

/* WATSON's white LEDs and PIXL's flood lamps, lit while the arm images a rock up close. */

const ledFx = (() => {
  const group = new Group()
  group.name = 'rover_leds'
  const material = new MeshBasicMaterial({
    color: roverLedTuning.colour,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  })
  const dotGeometry = new SphereGeometry(roverLedTuning.dotSize, 6, 4)
  const dots = Array.from({ length: roverLedTuning.count }, () => {
    const dot = new Mesh(dotGeometry, material)
    dot.renderOrder = 3
    group.add(dot)
    return dot
  })
  const pool = new Mesh(
    new CircleGeometry(roverLedTuning.poolRadius, 24),
    new MeshBasicMaterial({
      color: roverLedTuning.colour,
      transparent: true,
      opacity: 0,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  )
  pool.rotation.x = -Math.PI / 2
  pool.renderOrder = 3
  group.add(pool)
  group.visible = false
  return { group, dots, pool }
})()

type Wheel = {
  /** Wheel centre in the Wheels_objs frame. */
  rest: Vector3
  steer: Object3D
  spin: Object3D
  /** Front and rear wheels steer; the middle pair does not. */
  steers: boolean
  /** Distance from the middle axle along the body, metres, signed toward the nose. */
  fromMiddle: number
  /** Turning in place: the steer angle that rolls it round the rover's centre, and metres it rolls per radian of turn. */
  turnSteer: number
  turnArm: number
}

type Arm = {
  joints: Object3D[]
  rest: Quaternion[]
  /** Tool points in the turret's own frame. */
  tools: { drill: Vector3; watson: Vector3; center: Vector3 }
  cable: Object3D | null
  /** The sample gripper on the turret (gripper.ts). */
  gripper: Gripper
  welder: Welder
  /** Smoothed pose the joints are actually in. */
  current: Quaternion[]
  /**
   * Past the ready pose: working, or moving between jobs out in front. The arm only
   * folds or unfolds through the ready pose, a joint group at a time, so the folded
   * links never sweep through each other or the body.
   */
  out: boolean
  /** Joint group of the fold or unfold under way, an index into the sequence. */
  stage: number
  /** Where the last fold or unfold was headed, so a change of mind restarts the sequence. */
  folding: boolean | null
  /** Joint speed of the last job, rad/s. */
  speed: number
  /**
   * The elbow's long way round, once started: a fixed axis (in its own frame) and the
   * radians still to turn. Fixed so it cannot flip direction as it passes half a turn.
   */
  elbowSweep: { axis: Vector3; left: number } | null
  /** Seconds the current fold or unfold stage has run, so a stage that never settles is finished off. */
  stageSeconds: number
  /** Seconds out in front with no job, heading back to ready: one that never settles there still folds. */
  idleSeconds: number
  /** Last job was on Ginny on the pad: unfold and fold through the side ready pose, left of the mast. */
  rear: boolean
  /**
   * The job the arm's route was planned for (null: heading back to fold), the
   * waypoints still to pass on the way, and where the arm is now. The route is
   * planned once per job and only ever moves forward, so the arm never turns back.
   */
  route: string | null
  waypoints: Waypoint[]
  waypointSeconds: number
  zone: Zone
  /** Elbow pick and lift kept from frame to frame for the job, and for the waypoint poses. */
  goalMemo: SolveMemo
  wayMemo: SolveMemo
}

/** Poses the arm passes through: in front, up on the left side clear of the mast, and over the deck by the pad. */
type Waypoint = 'ready' | 'side' | 'rear'
type Zone = 'front' | 'side' | 'rear'

/** Kept between solves of one goal so the elbow and lift do not flip between frames. */
type SolveMemo = { pick: number | null; lift: number; lowerClearSince: number | null }

function freshMemo(): SolveMemo {
  return { pick: null, lift: 0, lowerClearSince: null }
}

type Mast = {
  /** Turns the head about the mast's long axis (its own y). */
  pan: Object3D
  /** Tips the head up and down about the elevation axle (its own y). */
  tilt: Object3D
  /** The camera head itself: Mastcam-Z, NavCams and the housing. */
  head: Object3D
  panRest: Quaternion
  tiltRest: Quaternion
  /** The camera face's direction in each joint's own frame, with both angles at zero. */
  facePan: Vector3
  faceTilt: Vector3
  panAngle: number
  tiltAngle: number
  /** Where the idle head is looking, in the rover's frame, and when it picks somewhere new. */
  glance: Vector3
  glanceAt: number
  lastDistance: number
  /** While busy: looking at Ginny until glimpseUntil, and not again before nextGlimpse. */
  glimpseUntil: number
  nextGlimpse: number
}

/** Seconds after the last turn in place that the wheels stay steered for it, and how fast they steer, blend per second. */
const turnHoldSeconds = 0.4
const turnSteerRate = 2.5

type Antenna = { node: Object3D; rest: Quaternion; angle: number; goal: number; nextAt: number }

type Rig = {
  root: Object3D
  wheels: Wheel[]
  wheelRadius: number
  arm: Arm | null
  /** The pad charger that rises from the hub (chargeArm.ts). */
  chargeArm: ChargeArm
  /** Ginny's landing pad, folding away and fanning out (deckPad.ts). */
  deckPad: DeckPad
  mast: Mast | null
  antenna: Antenna | null
  /** 0 steering for driving .. 1 steered for turning in place. */
  turnBlend: number
  dustCarry: { value: number }
  jetCarry: { value: number }
  panelCarry: { value: number }
  sparkCarry: { value: number }
}

function rigFor(root: Object3D, padParts: Object3D): Rig {
  const cached = root.userData.percyRig as Rig | undefined
  if (cached) return cached
  root.updateMatrixWorld(true)
  const rig: Rig = {
    root,
    wheels: splitWheels(root),
    wheelRadius: roverTuning.wheelRadius,
    arm: rigArm(root),
    chargeArm: createChargeArm(root, padParts),
    // Ginny's landing pad on the rear deck.
    deckPad: fitDeckPad(root, padParts),
    mast: rigMast(root),
    antenna: rigAntenna(root),
    turnBlend: 0,
    dustCarry: { value: 0 },
    jetCarry: { value: 0 },
    panelCarry: { value: 0 },
    sparkCarry: { value: 0 },
  }
  root.userData.percyRig = rig
  return rig
}

/** A node by its name in the file. The loader drops dots from names (arm.001 becomes arm001), so try both. */
function nodeNamed(root: Object3D, name: string): Object3D | undefined {
  return root.getObjectByName(name) ?? root.getObjectByName(PropertyBinding.sanitizeNodeName(name))
}

/** obj's transform relative to root, whether or not root sits in a scene yet. */
function relativeMatrix(root: Object3D, obj: Object3D): Matrix4 {
  return new Matrix4().copy(root.matrixWorld).invert().multiply(obj.matrixWorld)
}

function splitWheels(root: Object3D): Wheel[] {
  const holder = root.getObjectByName('Wheels_objs')
  if (!holder) return []
  const meshes: Mesh[] = []
  holder.traverse((child) => {
    if (child instanceof Mesh) meshes.push(child)
  })
  const toHolder = relativeMatrix(root, holder).invert()
  // roverWheels is in the model's frame (after its 180° root turn); seeds are in the holder's.
  const seeds = roverWheels.map((wheel) => new Vector3(wheel.x, 0, wheel.z).applyMatrix4(toHolder))
  const boxes = seeds.map(() => new Box3())
  const parts = seeds.map(() => [] as { mesh: Mesh; index: number[]; local: Matrix4 }[])
  const point = new Vector3()
  for (const mesh of meshes) {
    const geometry = mesh.geometry as BufferGeometry
    const position = geometry.getAttribute('position') as BufferAttribute
    const local = new Matrix4().copy(holder.matrixWorld).invert().multiply(mesh.matrixWorld)
    const source = geometry.index ? Array.from(geometry.index.array) : Array.from({ length: position.count }, (_, i) => i)
    const buckets = seeds.map(() => [] as number[])
    const corners = [new Vector3(), new Vector3(), new Vector3()]
    for (let t = 0; t + 2 < source.length; t += 3) {
      let cx = 0
      let cz = 0
      for (let k = 0; k < 3; k += 1) {
        corners[k].fromBufferAttribute(position, source[t + k]).applyMatrix4(local)
        cx += corners[k].x / 3
        cz += corners[k].z / 3
      }
      let best = 0
      let bestDistance = Number.POSITIVE_INFINITY
      seeds.forEach((seed, index) => {
        const d = (seed.x - cx) ** 2 + (seed.z - cz) ** 2
        if (d < bestDistance) {
          bestDistance = d
          best = index
        }
      })
      buckets[best].push(source[t], source[t + 1], source[t + 2])
      for (const corner of corners) boxes[best].expandByPoint(corner)
    }
    buckets.forEach((index, wheel) => {
      if (index.length > 0) parts[wheel].push({ mesh, index, local })
    })
  }

  const middleZ = seeds.reduce((sum, seed, index) => (Math.abs(roverWheels[index].z) < 0.5 ? seed.z : sum), 0)
  const wheels = seeds.map((seed, index) => {
    const centre = boxes[index].isEmpty() ? seed.clone() : boxes[index].getCenter(point).clone()
    const steer = new Object3D()
    steer.name = `wheel_steer_${index}`
    steer.position.copy(centre)
    const spin = new Object3D()
    spin.name = `wheel_spin_${index}`
    steer.add(spin)
    holder.add(steer)
    const shift = new Matrix4().makeTranslation(-centre.x, -centre.y, -centre.z)
    for (const part of parts[index]) {
      const geometry = new BufferGeometry()
      const source = part.mesh.geometry as BufferGeometry
      for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute)
      geometry.setIndex(part.index)
      geometry.boundingSphere = source.boundingSphere?.clone() ?? null
      if (!geometry.boundingSphere) geometry.computeBoundingSphere()
      const piece = new Mesh(geometry, part.mesh.material as Material | Material[])
      piece.castShadow = part.mesh.castShadow
      piece.receiveShadow = part.mesh.receiveShadow
      piece.matrixAutoUpdate = false
      piece.matrix.copy(shift).multiply(part.local)
      // Culling uses the whole set's sphere around the old origin; keep it simple and always draw.
      piece.frustumCulled = false
      spin.add(piece)
    }
    return {
      rest: centre,
      steer,
      spin,
      steers: Math.abs(roverWheels[index].z) > 0.5,
      // Holder frame faces the other way from the model frame: its +z is the nose.
      fromMiddle: centre.z - middleZ,
      ...turnInPlace(roverWheels[index].x, roverWheels[index].z, Math.abs(roverWheels[index].z) > 0.5),
    }
  })
  for (const mesh of meshes) mesh.visible = false
  return wheels
}

/**
 * A wheel at (x, z) in the model frame (nose -z) turning the rover about its centre:
 * the steer that lines it up with the circle it rolls round (corner wheels only, within
 * a quarter turn either way), and metres it rolls forward per radian of yaw. A turn of
 * +yaw moves the point (x, z) along (z, -x); the steered wheel rolls along (-sin a, -cos a).
 */
function turnInPlace(x: number, z: number, steers: boolean): { turnSteer: number; turnArm: number } {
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

function rigArm(root: Object3D): Arm | null {
  const joints = armJoints.map((name) => root.getObjectByName(name))
  if (joints.some((joint) => !joint)) return null
  const chain = joints as Object3D[]
  const [, , , wrist, turret] = chain
  // The wrist housing is a separate node; it belongs with the wrist.
  const housing = nodeNamed(root, 'arm.001')
  if (housing && housing.parent !== wrist) wrist.attach(housing)
  const toTurret = relativeMatrix(root, turret).invert()
  const inTurret = (name: string, fallback: Vector3) => {
    const node = root.getObjectByName(name)
    if (!node) return fallback
    const box = new Box3().setFromObject(node)
    const centre = box.isEmpty() ? new Vector3().setFromMatrixPosition(node.matrixWorld) : box.getCenter(new Vector3())
    // setFromObject is in world; bring it into root space, then turret space.
    centre.applyMatrix4(new Matrix4().copy(root.matrixWorld).invert())
    return centre.applyMatrix4(toTurret)
  }
  const turretBox = new Box3().setFromObject(turret)
  const centreWorld = turretBox.getCenter(new Vector3())
  const center = centreWorld.applyMatrix4(new Matrix4().copy(root.matrixWorld).invert()).applyMatrix4(toTurret)
  // The gripper points the way the arm aims its middle: straight on from the wrist.
  const ahead = center.clone().sub(new Vector3().setFromMatrixPosition(relativeMatrix(root, wrist)).applyMatrix4(toTurret))
  const metres = new Vector3().setFromMatrixScale(relativeMatrix(root, turret)).x
  const across = turretBox.getSize(new Vector3())
  const exit = Math.min(across.x, across.y, across.z) / 2
  return {
    joints: chain,
    rest: chain.map((joint) => joint.quaternion.clone()),
    tools: { drill: inTurret('corring_drill', center), watson: inTurret('WATSON', center), center },
    cable: root.getObjectByName('arm_cable_etc') ?? null,
    gripper: createGripper(turret, center, ahead, metres, exit),
    welder: createWelder(turret, center, ahead, metres, exit),
    current: chain.map((joint) => joint.quaternion.clone()),
    out: false,
    stage: 0,
    folding: null,
    speed: roverArmTuning.scienceSpeed,
    elbowSweep: null,
    stageSeconds: 0,
    idleSeconds: 0,
    rear: false,
    route: null,
    waypoints: [],
    waypointSeconds: 0,
    zone: 'front',
    goalMemo: freshMemo(),
    wayMemo: freshMemo(),
  }
}

/**
 * Stand the mast up (the model has it folded on the deck) and find the head's pan
 * and tilt joints. The face direction comes from the model: the side carrying
 * Mastcam-Z, the NavCams and SuperCam's lens.
 */
function rigMast(root: Object3D): Mast | null {
  const hinge = nodeNamed(root, 'Cylinder')
  const pan = nodeNamed(root, 'top')
  const tilt = nodeNamed(root, 'Cylinder.002')
  const head = tilt?.children.find((child) => child.name === 'head')
  if (!hinge || !pan || !tilt || !head) return null
  hinge.quaternion.multiply(new Quaternion().setFromAxisAngle(yAxis, roverMastTuning.deployAngle))
  hinge.updateMatrixWorld(true)
  const face = new Vector3(roverMastTuning.face.x, 0, roverMastTuning.face.z).normalize()
  const inFrame = (node: Object3D) => {
    const turn = new Quaternion()
    relativeMatrix(root, node).decompose(new Vector3(), turn, new Vector3())
    return face.clone().applyQuaternion(turn.invert())
  }
  return {
    pan,
    tilt,
    head,
    panRest: pan.quaternion.clone(),
    tiltRest: tilt.quaternion.clone(),
    facePan: inFrame(pan),
    faceTilt: inFrame(tilt),
    panAngle: 0,
    tiltAngle: 0,
    glance: new Vector3(0, 0, -8),
    glanceAt: 0,
    lastDistance: 0,
    glimpseUntil: 0,
    nextGlimpse: 0,
  }
}

function rigAntenna(root: Object3D): Antenna | null {
  const node = nodeNamed(root, 'antenna_hg')
  return node ? { node, rest: node.quaternion.clone(), angle: 0, goal: 0, nextAt: 4 } : null
}

// ---------------------------------------------------------------------------
// Per frame

const up = new Vector3()
const tmpQ = new Quaternion()
const parentQ = new Quaternion()
const changeQ = new Quaternion()
const crossV = new Vector3()
const rootQ = new Quaternion()

function animate(rig: Rig, dt: number, time: number) {
  animateWheels(rig, dt)
  if (rig.arm) animateArm(rig, rig.arm, dt, time)
  else ledFx.group.visible = false
  animateChargeArm(rig.chargeArm, rig.root, dt, time)
  animateDeckPad(rig.deckPad, dt)
  if (rig.mast) animateMast(rig, rig.mast, dt, time)
  if (rig.antenna) animateAntenna(rig.antenna, dt, time)
}

const yAxis = new Vector3(0, 1, 0)
const headAt = new Vector3()
const lookAt = new Vector3()
const inJoint = new Vector3()
const toJoint = new Matrix4()
const turnQ = new Quaternion()

/** Signed step toward `delta` radians this frame, easing over the last stretch. */
function easeStep(delta: number, speed: number, ease: number, dt: number): number {
  const size = Math.abs(delta)
  if (size < 1e-5) return 0
  return Math.sign(delta) * Math.min(size, speed * Math.min(1, Math.max(0.2, size / ease)) * dt)
}

function wrapAngle(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle))
}

/** Angle to turn a joint about its own y so `face` (in the joint's frame at zero) points at a world point. */
function aimAngle(joint: Object3D, face: Vector3, point: Vector3): number {
  joint.updateMatrixWorld(true)
  inJoint.copy(point).applyMatrix4(toJoint.copy(joint.matrixWorld).invert())
  return wrapAngle(Math.atan2(inJoint.x, inJoint.z) - Math.atan2(face.x, face.z))
}

/** The head follows Ginny when she is close, and otherwise looks about. */
function animateMast(rig: Rig, mast: Mast, dt: number, time: number) {
  const tuning = roverMastTuning
  mast.pan.parent?.updateWorldMatrix(true, false)
  mast.tilt.getWorldPosition(headAt)
  const craft = roverLive.craft
  lookAt.set(craft.x, craft.y + tuning.lookHeight, craft.z)
  const near = headAt.distanceTo(lookAt) < tuning.watchRange
  roverLive.mastWatching = near
  const driving = Math.abs(roverLive.distance - mast.lastDistance) > 1e-4
  mast.lastDistance = roverLive.distance
  // Working a rock (not set aside for Ginny) or driving is a job: Ginny only gets a glimpse.
  const working = roverActivity(useCampaign.getState().live.rover) != null && !roverTaskHeld()
  let watching = false
  if (!near) {
    // Out of range: she gets a fresh look as soon as she comes back.
    mast.glimpseUntil = 0
    mast.nextGlimpse = 0
  } else if (!working && !driving) {
    watching = true
  } else {
    if (time >= mast.nextGlimpse) {
      mast.glimpseUntil = time + tuning.glimpseSeconds
      mast.nextGlimpse =
        mast.glimpseUntil + tuning.glimpseGap.min + Math.random() * (tuning.glimpseGap.max - tuning.glimpseGap.min)
    }
    watching = time < mast.glimpseUntil
  }
  if (!watching && working) {
    // Watch the arm's work on the rock in front.
    const spot = roverArmTuning.workSpot
    lookAt.set(spot.x, 0, spot.z).applyMatrix4(rig.root.matrixWorld)
  } else if (!watching) {
    if (time >= mast.glanceAt) {
      // Somewhere on the ground: mostly ahead while driving, anywhere round the front otherwise.
      const back = !driving && Math.random() < tuning.lookBackChance
      const spread = driving ? tuning.glanceBearing * 0.35 : tuning.glanceBearing
      const bearing = (back ? Math.PI : 0) + (Math.random() * 2 - 1) * spread
      const distance = tuning.glanceDistance.min + Math.random() * (tuning.glanceDistance.max - tuning.glanceDistance.min)
      mast.glance.set(Math.sin(bearing) * distance, 0, -Math.cos(bearing) * distance)
      mast.glanceAt = time + tuning.glanceSeconds.min + Math.random() * (tuning.glanceSeconds.max - tuning.glanceSeconds.min)
    }
    lookAt.copy(mast.glance).applyMatrix4(rig.root.matrixWorld)
  }
  if (roverLive.mastFaceAhead) {
    // About to set off again: look straight down the track first.
    watching = false
    lookAt.set(0, 0, -tuning.glanceDistance.max).applyMatrix4(rig.root.matrixWorld)
  }
  const speed = watching ? tuning.trackSpeed : tuning.glanceSpeed

  // Pan first, measured with the head level, then tilt with the pan applied.
  mast.pan.quaternion.copy(mast.panRest)
  mast.tilt.quaternion.copy(mast.tiltRest)
  const wantPan = aimAngle(mast.pan, mast.facePan, lookAt)
  const panTurn = easeStep(wrapAngle(wantPan - mast.panAngle), speed, tuning.easeAngle, dt)
  mast.panAngle = wrapAngle(mast.panAngle + panTurn)
  mast.pan.quaternion.multiply(turnQ.setFromAxisAngle(yAxis, mast.panAngle))
  // The tilt joint is measured in the panned frame, so carry the pan down to it first.
  mast.pan.updateMatrixWorld(true)
  const wantTilt = Math.min(tuning.tiltLimit, Math.max(-tuning.tiltLimit, aimAngle(mast.tilt, mast.faceTilt, lookAt)))
  const tiltTurn = easeStep(wantTilt - mast.tiltAngle, speed, tuning.easeAngle, dt)
  mast.tiltAngle += tiltTurn
  mast.tilt.quaternion.multiply(turnQ.setFromAxisAngle(yAxis, mast.tiltAngle))
  mast.pan.updateMatrixWorld(true)
  roverLive.mastAhead =
    roverLive.mastFaceAhead &&
    Math.abs(wrapAngle(wantPan - mast.panAngle)) < 0.12 &&
    Math.abs(wantTilt - mast.tiltAngle) < 0.12
  roverLive.mastSpeed = dt > 0 ? (Math.abs(panTurn) + Math.abs(tiltTurn)) / dt : 0
}

/** The high-gain antenna re-points a little every half minute or so, as if tracking Earth. */
function animateAntenna(antenna: Antenna, dt: number, time: number) {
  if (time >= antenna.nextAt) {
    antenna.goal = (Math.random() * 2 - 1) * 0.35
    antenna.nextAt = time + 20 + Math.random() * 25
  }
  const turn = easeStep(antenna.goal - antenna.angle, 0.12, 0.1, dt)
  if (turn === 0) return
  antenna.angle += turn
  // About the rover's up axis, which is also the antenna's parent's y.
  antenna.node.quaternion.copy(antenna.rest).premultiply(turnQ.setFromAxisAngle(yAxis, antenna.angle))
  roverLive.mastSpeed += Math.abs(turn) / Math.max(dt, 1e-3)
}

function animateWheels(rig: Rig, dt: number) {
  // Turning in place to face Ginny: the corner wheels swing to the diamond first and back after.
  const turning = performance.now() / 1000 - roverLive.turnAt < turnHoldSeconds
  const goal = turning ? 1 : 0
  rig.turnBlend += Math.sign(goal - rig.turnBlend) * Math.min(Math.abs(goal - rig.turnBlend), dt * turnSteerRate)
  const blend = rig.turnBlend * rig.turnBlend * (3 - 2 * rig.turnBlend)
  const curvature = roverLive.curvature
  rig.wheels.forEach((wheel, index) => {
    wheel.steer.position.set(wheel.rest.x, wheel.rest.y + (roverLive.wheelOffsets[index] ?? 0), wheel.rest.z)
    // Corner wheels point along the arc the body follows: atan(distance from the middle axle · curvature).
    const driving = wheel.steers ? Math.atan(wheel.fromMiddle * curvature) : 0
    wheel.steer.rotation.y = driving + (wheel.turnSteer - driving) * blend
    // Driven metres, plus what each wheel rolled round the centre on turns in place.
    wheel.spin.rotation.x = (roverLive.distance + wheel.turnArm * roverLive.turnSpin) / rig.wheelRadius
  })
}

type Goal = {
  target: Vector3
  /** Unit direction the tool points, world. */
  aim: Vector3
  tool: keyof Arm['tools']
  /** Twist of the turret about the wrist, radians. */
  twist: number
  speed: number
  /** Rock grit thrown up while the tool is down, 0..1. */
  grit: number
  /** Fitting an upgrade: what the tool does, at which point on Ginny. */
  /** Fitting an upgrade: the gripper holds the part at `hold`, and the welder works at `spot`, its arc lit or not. */
  install?: { hold: Vector3; spot: Vector3; waiting: boolean; holding: boolean; welding: boolean; arc: boolean }
  /** Collecting a sample: the turret holds off while the gripper goes in. */
  grip?: boolean
}

const goalTarget = new Vector3()
const goalAim = new Vector3()
const local = new Vector3()

const readyPose = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()]
const readyTarget = new Vector3()
const readyAim = new Vector3()

function animateArm(rig: Rig, arm: Arm, dt: number, time: number) {
  rig.root.updateWorldMatrix(true, false)
  rig.root.getWorldQuaternion(rootQ)
  up.set(0, 1, 0).applyQuaternion(rootQ)
  installFx.glow.visible = false
  // A science stop set aside for Ginny: the arm lifts to its ready pose and waits there.
  const sciencePaused = roverTaskHeld() && roverActivity(useCampaign.getState().live.rover) != null
  const goal =
    installGoal(rig, time) ?? cleaningGoal(rig, time) ?? handOverGoal(rig) ?? (sciencePaused ? null : scienceGoal(rig, time))
  // Folding away runs at the pace of the job it finished.
  if (goal) arm.speed = goal.speed
  // Folded, the next job picks which ready pose to unfold to; out, the route decides.
  if (goal && !arm.out) arm.rear = goal.tool === 'center'
  const speed = arm.speed

  // Out, the arm follows a route planned once per job: through fixed waypoints, then
  // straight to the job, never back. Between the ready pose and the stow it folds or
  // unfolds one joint group at a time. Nothing here holds the arm back from a pose that
  // grazes the head or the pad: a slight pass-through beats stopping and jittering.
  let target: readonly Quaternion[]
  let joints: readonly number[] | null = null
  // Past its waypoints and moving onto the job itself, so slowing down means it is there.
  let onGoal = false
  if (arm.out) {
    const key = goal ? jobKey(goal) : null
    if (key !== arm.route) planRoute(rig, arm, goal, key)
    if (arm.waypoints.length > 0) {
      const next = arm.waypoints[0]
      target = waypointPose(rig, arm, next)
      arm.waypointSeconds += dt
      // A waypoint a hair out of reach is passed anyway after the timeout.
      if (arrived(arm, target, allJoints) || arm.waypointSeconds > roverArmTuning.stageTimeout) {
        arm.waypoints.shift()
        arm.waypointSeconds = 0
        arm.elbowSweep = null
        arm.zone = next === 'ready' ? 'front' : next
        arm.wayMemo = freshMemo()
      }
      arm.idleSeconds = 0
    } else if (goal) {
      target = solveArm(rig, arm, goal, arm.goalMemo)
      onGoal = true
      arm.zone = goal.tool === 'center' ? 'rear' : 'front'
      arm.idleSeconds = 0
    } else {
      target = solveReady(rig, arm, arm.rear)
      arm.idleSeconds = sciencePaused ? 0 : arm.idleSeconds + dt
      // The ready pose can be a hair out of reach (Percy on a slope, a joint easing in
      // forever): past the timeout, snap the last bit and fold anyway, so the arm never stays out.
      const stuck = arm.idleSeconds > roverArmTuning.stageTimeout
      if (stuck) for (const index of allJoints) arm.current[index].copy(target[index])
      if (!sciencePaused && (stuck || arrived(arm, target, allJoints))) {
        arm.out = false
        arm.idleSeconds = 0
        arm.elbowSweep = null
        arm.route = null
      }
    }
  } else {
    const unfolding = goal != null
    if (arm.folding !== unfolding) {
      arm.folding = unfolding
      arm.stage = 0
      arm.stageSeconds = 0
      arm.wayMemo = freshMemo()
    }
    // Both ready poses unfold and fold the same way: out in front first, then up.
    const order = unfolding ? roverArmTuning.unfoldOrder : roverArmTuning.foldOrder
    target = unfolding ? solveReady(rig, arm, arm.rear) : arm.rest
    // A stage that has not settled in time is finished off, so the arm can never hang
    // mid-fold. Not while the elbow is still on its long way round: that always ends.
    if (arm.stage < order.length && arm.stageSeconds > roverArmTuning.stageTimeout && !arm.elbowSweep) {
      for (const index of order[arm.stage]) arm.current[index].copy(target[index])
      arm.elbowSweep = null
    }
    const stageBefore = arm.stage
    while (arm.stage < order.length && arrived(arm, target, order[arm.stage])) arm.stage += 1
    arm.stageSeconds = arm.stage === stageBefore ? arm.stageSeconds + dt : 0
    if (arm.stage >= order.length) {
      arm.elbowSweep = null
      if (unfolding) {
        arm.out = true
        arm.zone = arm.rear ? 'side' : 'front'
        arm.route = null
        arm.waypoints = []
      }
      arm.folding = null
    } else {
      joints = order[arm.stage]
    }
  }

  // Folding and unfolding go at least foldSpeed, so a slow science arm is not half a minute unpacking.
  const moveSpeed = arm.out ? speed : Math.max(speed, roverArmTuning.foldSpeed)
  const turned = moveJoints(arm, target, joints ?? allJoints, moveSpeed, dt)
  setChain(arm, arm.current)
  roverLive.armSpeed = dt > 0 ? turned / dt : 0
  // A job on Ginny starts its puff, grab or fitting once the tool is there, or as close as it will get.
  if (goal && onGoal && goal.tool === 'center') {
    toolWorld.copy(arm.tools[goal.tool]).applyMatrix4(arm.joints[4].matrixWorld)
    const near = goal.install ? installTuning.reachDistance : goal.grip ? gripperTuning.reachDistance : cleanTiming.reachDistance
    if (toolWorld.distanceTo(goal.target) < near || roverLive.armSpeed < 0.02) {
      if (!goal.install) markArmReached()
      else if (goal.install.waiting) useCampaign.getState().installArrived()
    }
  }
  roverLive.armStowed = !arm.out && arm.folding == null && goal == null
  let fromRest = 0
  arm.joints.forEach((joint, index) => {
    fromRest = Math.max(fromRest, arm.current[index].angleTo(arm.rest[index]))
    joint.quaternion.copy(arm.current[index])
  })
  arm.joints[0].updateMatrixWorld(true)
  if (roverLive.armStowed) roverLive.tubeHeld = false
  const fit = goal?.install
  if (fit && !fit.waiting) {
    // The gripper takes the part to its place and holds it there; the welder follows.
    const { shown } = arm.gripper
    const reach = fit.holding ? Math.min(1, shown.reach + dt / gripperTuning.extendSeconds) : Math.max(0, shown.reach - dt / gripperTuning.retractSeconds)
    const pose = { reach, closed: fit.holding ? 1 : 0, holding: fit.holding, done: false }
    animateGripper(arm.gripper, arm.joints[4], fit.hold, pose, false, dt, true)
    animateWelder(arm.welder, arm.joints[4], fit.welding ? fit.spot : null, dt)
  } else {
    // On its way to her with a part, the fingers already have it.
    if (fit) animateGripper(arm.gripper, arm.joints[4], fit.hold, { reach: 0, closed: 1, holding: true, done: false }, false, dt, true)
    else animateGripper(arm.gripper, arm.joints[4], sampleBox(rig), handOverGrip(), roverLive.tubeHeld, dt)
    animateWelder(arm.welder, arm.joints[4], null, dt)
  }
  // The cable bundle is modelled for the stowed arm only.
  if (arm.cable) arm.cable.visible = fromRest < 0.04
  if (goal && arm.out) emitArmEffects(rig, arm, goal, dt)
  showLeds(arm, goal, time)
}

const ledSide = new Vector3()
const ledUp = new Vector3()

/** WATSON's LED ring and PIXL's lamps, blinking once per exposure while it studies a rock up close. */
function showLeds(arm: Arm, goal: Goal | null, time: number) {
  const tuning = roverLedTuning
  const lit =
    goal != null &&
    arm.out &&
    goal.tool === 'watson' &&
    time % (tuning.onSeconds + tuning.offSeconds) < tuning.onSeconds
  if (!lit) {
    ledFx.group.visible = false
    return
  }
  const lens = toolWorld.copy(arm.tools.watson).applyMatrix4(arm.joints[4].matrixWorld)
  if (lens.distanceTo(goal.target) > 0.25) {
    ledFx.group.visible = false
    return
  }
  ledFx.group.visible = true
  // A ring across the tool's aim, just in front of the lens.
  ledSide.set(1, 0, 0)
  if (Math.abs(ledSide.dot(goal.aim)) > 0.9) ledSide.set(0, 0, 1)
  ledSide.addScaledVector(goal.aim, -ledSide.dot(goal.aim)).normalize()
  ledUp.crossVectors(goal.aim, ledSide)
  ledFx.dots.forEach((dot, index) => {
    const angle = (index / ledFx.dots.length) * Math.PI * 2
    dot.position
      .copy(lens)
      .addScaledVector(goal.aim, 0.03)
      .addScaledVector(ledSide, Math.cos(angle) * tuning.ringRadius)
      .addScaledVector(ledUp, Math.sin(angle) * tuning.ringRadius)
  })
  const ground = terrainHeight(lens.x, lens.z, terrainTuning)
  ledFx.pool.position.set(lens.x, ground + 0.006, lens.z)
  ;(ledFx.pool.material as MeshBasicMaterial).opacity = tuning.poolOpacity
}

const allJoints = [0, 1, 2, 3, 4] as const

function arrived(arm: Arm, target: readonly Quaternion[], joints: readonly number[]): boolean {
  return joints.every((index) => arm.current[index].angleTo(target[index]) < 0.01)
}

/**
 * Turn `joints` toward `target` together, so they all arrive at once and the arm
 * moves along a straight line between poses. Slows near the end. Returns the largest
 * angle turned this frame, radians.
 */
function moveJoints(arm: Arm, target: readonly Quaternion[], joints: readonly number[], speed: number, dt: number): number {
  let longest = 0
  const movesElbow = joints.includes(elbowIndex)
  if (!movesElbow) arm.elbowSweep = null
  // The elbow turns the long way round (opening through straight) when the short way
  // would fold it tighter than the stow, which passes the forearm through the upper arm.
  // Once started, the sweep keeps its axis and counts down its own angle: measuring the
  // remaining angle afresh each frame flips direction past half a turn and never settles.
  if (movesElbow && !arm.elbowSweep && foldsThrough(arm, arm.current[elbowIndex], target[elbowIndex])) {
    const axis = rotationAxis(arm.current[elbowIndex], target[elbowIndex])
    const angle = arm.current[elbowIndex].angleTo(target[elbowIndex])
    if (axis) arm.elbowSweep = { axis: axis.negate(), left: Math.PI * 2 - angle }
  }
  const sweep = movesElbow ? arm.elbowSweep : null
  const remaining = (index: number) => (index === elbowIndex && sweep ? sweep.left : arm.current[index].angleTo(target[index]))
  for (const index of joints) longest = Math.max(longest, remaining(index))
  if (longest < 1e-5) return 0
  const ease = Math.min(1, Math.max(0.2, longest / roverArmTuning.easeAngle))
  const step = Math.min(longest, speed * ease * dt)
  for (const index of joints) {
    const share = (step * remaining(index)) / longest
    if (index === elbowIndex && sweep) {
      const turn = Math.min(share, sweep.left)
      arm.current[index].multiply(stepQ.setFromAxisAngle(sweep.axis, turn)).normalize()
      sweep.left -= turn
      // Done: the short way covers whatever the target has moved since (no snap).
      if (sweep.left <= 1e-3) arm.elbowSweep = null
    } else turnToward(arm.current[index], target[index], share)
  }
  return step
}

/** The unit axis, in `from`'s own frame, of the short rotation onto `to`, or null when they match. */
function rotationAxis(from: Quaternion, to: Quaternion): Vector3 | null {
  relQ.copy(from).invert().multiply(to)
  if (relQ.w < 0) relQ.set(-relQ.x, -relQ.y, -relQ.z, -relQ.w)
  const sine = Math.sqrt(Math.max(0, 1 - relQ.w * relQ.w))
  if (sine < 1e-6) return null
  return new Vector3(relQ.x / sine, relQ.y / sine, relQ.z / sine)
}

const elbowIndex = 2
const relQ = new Quaternion()
const stepQ = new Quaternion()
const stepAxis = new Vector3()
const bendQ = new Quaternion()
const towardUpper = new Vector3()
const towardWrist = new Vector3()

/** Turn `current` toward `target` by `step` radians about the short rotation between them. */
function turnToward(current: Quaternion, target: Quaternion, step: number) {
  relQ.copy(current).invert().multiply(target)
  if (relQ.w < 0) relQ.set(-relQ.x, -relQ.y, -relQ.z, -relQ.w)
  const angle = 2 * Math.acos(Math.min(1, relQ.w))
  if (angle < 1e-6) return
  const sine = Math.sqrt(Math.max(1e-12, 1 - relQ.w * relQ.w))
  stepAxis.set(relQ.x / sine, relQ.y / sine, relQ.z / sine)
  // Normalised each step: thousands of small turns otherwise drift off unit length,
  // and the angle read back stops matching the turn, so the joint never settles.
  current.multiply(stepQ.setFromAxisAngle(stepAxis, Math.min(step, angle))).normalize()
}

/** Angle between upper arm and forearm at the elbow for an elbow rotation, radians: small is folded shut. */
function elbowBend(arm: Arm, elbowQ: Quaternion): number {
  const elbow = arm.joints[elbowIndex]
  towardUpper.copy(elbow.position).negate()
  towardWrist.copy(arm.joints[elbowIndex + 1].position).multiply(elbow.scale).applyQuaternion(elbowQ)
  return towardUpper.angleTo(towardWrist)
}

/** Whether the short way from one elbow rotation to another folds tighter than either end. */
function foldsThrough(arm: Arm, from: Quaternion, to: Quaternion): boolean {
  const floor = Math.min(elbowBend(arm, from), elbowBend(arm, to)) - 0.02
  for (let k = 1; k < 8; k += 1) {
    if (elbowBend(arm, bendQ.copy(from).slerp(to, k / 8)) < floor) return true
  }
  return false
}

/**
 * The ready pose the arm unfolds to and folds from: the turret over the ground in
 * front for science, or up on the left side, clear of the mast, for jobs on Ginny.
 */
function solveReady(rig: Rig, arm: Arm, rear = false): readonly Quaternion[] {
  return waypointPose(rig, arm, rear ? 'side' : 'ready')
}

/** A waypoint's pose, solved with the waypoint memo so its elbow cannot flip mid-move. */
function waypointPose(rig: Rig, arm: Arm, which: Waypoint): readonly Quaternion[] {
  const spot = which === 'rear' ? roverArmTuning.rearReady : which === 'side' ? roverArmTuning.sideReady : roverArmTuning.ready
  readyTarget.set(spot.x, spot.y, spot.z).applyMatrix4(rig.root.matrixWorld)
  if (which === 'rear') {
    // Aim back and a little down, toward Ginny on the pad.
    readyAim.set(0, -0.35, 1).normalize().applyQuaternion(rootQ)
  } else {
    readyAim.copy(up).negate()
  }
  const pose = solveArm(rig, arm, { target: readyTarget, aim: readyAim, tool: 'center', twist: 0, speed: 0, grit: 0 }, arm.wayMemo)
  pose.forEach((q, index) => readyPose[index].copy(q))
  return readyPose
}

/** Which job a goal belongs to: a change of job plans a new route. */
function jobKey(goal: Goal): string {
  return goal.install ? 'install' : goal.tool === 'center' ? 'pad' : `science-${goal.tool}`
}

/**
 * Plan the way to a new job (or back to the fold, with no goal) from where the arm
 * is. Front and rear are joined only through the side pose, up on the left, so the
 * arm swings round away from the mast and head instead of across them. Within one
 * side it goes straight when the straight joint blend is clear, else via that side's
 * waypoint.
 */
function planRoute(rig: Rig, arm: Arm, goal: Goal | null, key: string | null) {
  const heading = arm.waypoints[0]
  routeFor(rig, arm, goal, key)
  // Already on the way to a waypoint the new route also passes: carry on from there
  // rather than turning back.
  const ahead = heading ? arm.waypoints.indexOf(heading) : -1
  if (ahead > 0) arm.waypoints = arm.waypoints.slice(ahead)
}

function routeFor(rig: Rig, arm: Arm, goal: Goal | null, key: string | null) {
  arm.route = key
  arm.goalMemo = freshMemo()
  arm.wayMemo = freshMemo()
  arm.waypointSeconds = 0
  const from = arm.zone
  if (!goal) {
    arm.waypoints = from === 'rear' ? ['rear', 'side'] : []
    arm.rear = from !== 'front'
    return
  }
  const toRear = goal.tool === 'center'
  arm.rear = toRear
  if (toRear) {
    if (from === 'front') arm.waypoints = ['ready', 'side', 'rear']
    else if (from === 'side') arm.waypoints = ['rear']
    else arm.waypoints = pathClear(rig, arm, arm.current, solveArm(rig, arm, goal, arm.goalMemo)) ? [] : ['rear']
  } else {
    if (from === 'rear') arm.waypoints = ['rear', 'side', 'ready']
    else if (from === 'side') arm.waypoints = ['ready']
    else arm.waypoints = pathClear(rig, arm, arm.current, solveArm(rig, arm, goal, arm.goalMemo)) ? [] : ['ready']
  }
}

const boxAt = new Vector3()
const boxSide = new Vector3()

/** Ginny's sample box in world space: low on her body, on the side facing Percy's shoulder. */
function sampleBox(rig: Rig): Vector3 {
  const { craft } = roverLive
  boxAt.set(craft.x, craft.y, craft.z)
  boxSide.setFromMatrixPosition(rig.arm!.joints[0].matrixWorld).sub(boxAt)
  boxSide.addScaledVector(up, -boxSide.dot(up)).normalize()
  return boxAt.addScaledVector(up, roverArmTuning.sampleBoxHeight).addScaledVector(boxSide, roverArmTuning.sampleBoxOut)
}

/** Collecting a sample: hold the turret off Ginny's sample box, a little above it, while the gripper goes in under her rotors. */
function handOverGoal(rig: Rig): Goal | null {
  const grip = handOverGrip()
  if (!grip || grip.done) return null
  const box = sampleBox(rig)
  goalAim.copy(boxSide).multiplyScalar(-0.92).addScaledVector(up, -0.4).normalize()
  goalTarget.copy(box).addScaledVector(goalAim, -gripperTuning.standoff)
  return { target: goalTarget, aim: goalAim, tool: 'center', twist: 0, speed: roverArmTuning.cleanSpeed, grit: 0, grip: true }
}

/** Cleaning Ginny: reach toward the panel, blow, then let go. */
function cleaningGoal(rig: Rig, time: number): Goal | null {
  const elapsed = cleaningElapsed()
  if (elapsed == null || elapsed >= cleanTiming.blowEnd) return null
  const panel = goalTarget.set(roverLive.panel.x, roverLive.panel.y, roverLive.panel.z)
  // Aim down onto the panel from above and from Percy's side.
  const shoulder = rig.arm!.joints[0].getWorldPosition(local)
  goalAim.copy(panel).sub(shoulder)
  goalAim.addScaledVector(up, -goalAim.dot(up))
  goalAim.normalize().multiplyScalar(0.6).addScaledVector(up, -0.8).normalize()
  const wobble = Math.sin(time * 5) * 0.05
  return { target: panel, aim: goalAim, tool: 'center', twist: wobble, speed: roverArmTuning.cleanSpeed, grit: 0 }
}

const installArea: Record<UpgradePart, InstallArea> = {
  battery: 'body',
  antenna: 'panel',
  solar: 'panel',
  chargeLink: 'body',
  coating: 'panel',
  gyro: 'panel',
  rotors: 'rotors',
  longBlades: 'rotors',
  legs: 'legs',
  camera: 'body',
  spectrometer: 'body',
  scoop: 'body',
  radar: 'body',
  flashlight: 'body',
  heater: 'body',
  // The Sample rack goes on Percy's own deck; the arm still makes its passes over Ginny for now.
  rack: 'body',
  filter: 'body',
  scanner: 'body',
  motorTune: 'rotors',
  wiper: 'panel',
  amplifier: 'panel',
  lens: 'body',
  bladePitch: 'rotors',
  sampleBox: 'body',
  fairing: 'body',
  windFin: 'body',
}

const installSpot = new Vector3()
const installHold = new Vector3()
const weldTip = new Vector3()
const craftQ = new Quaternion()

/** Fitting an upgrade: hold the turret off the part's place on Ginny while the gripper holds the part and the welder works round it. */
function installGoal(rig: Rig, time: number): Goal | null {
  const job = installing()
  if (!job || job.software) return null
  const spots = installTuning.spots[installArea[job.part]]
  // Welding, the torch goes round the spots: a moment to get to each, then the arc.
  const beat = time / installTuning.stepSeconds
  const welding = !job.waiting && job.progress >= installTuning.weldFrom && job.progress < installTuning.fitFrom
  craftPoint(spots[0], installHold)
  craftPoint(spots[Math.floor(beat) % spots.length], installSpot)
  // Reach in from Percy's side and a little above, like the cleaning puff.
  const shoulder = rig.arm!.joints[0].getWorldPosition(local)
  goalAim.copy(installHold).sub(shoulder)
  goalAim.addScaledVector(up, -goalAim.dot(up))
  goalAim.normalize().multiplyScalar(0.7).addScaledVector(up, -0.7).normalize()
  goalTarget.copy(installHold).addScaledVector(goalAim, -installTuning.standoff)
  return {
    target: goalTarget,
    aim: goalAim,
    tool: 'center',
    twist: 0,
    speed: roverArmTuning.installSpeed,
    grit: 0,
    install: {
      hold: installHold,
      spot: installSpot,
      waiting: job.waiting,
      holding: job.progress < installTuning.fitFrom,
      welding,
      arc: welding && beat % 1 > installTuning.moveShare,
    },
  }
}

/** A point in Ginny's frame, from her feet, in the world. */
function craftPoint(point: { x: number; y: number; z: number }, out: Vector3): Vector3 {
  const { craft, craftQuat: q } = roverLive
  return out.set(point.x, point.y, point.z).applyQuaternion(craftQ.set(q.x, q.y, q.z, q.w)).add(craft)
}

function scienceGoal(rig: Rig, time: number): Goal | null {
  const activity = roverActivity(useCampaign.getState().live.rover)
  if (!activity) return null
  const kind = activity.site.kind
  const spot = roverArmTuning.workSpot
  let offsetX = 0
  let offsetZ = 0
  if (kind === 'proximity') {
    const spots = roverArmTuning.proximitySpots
    const pick = spots[Math.floor(time / roverArmTuning.proximitySeconds) % spots.length]
    offsetX = pick.x
    offsetZ = pick.z
  }
  local.set(spot.x + offsetX, 0, spot.z + offsetZ).applyMatrix4(rig.root.matrixWorld)
  const ground = terrainHeight(local.x, local.z, terrainTuning)
  const press = kind === 'proximity' ? 0.05 : kind === 'drill' ? -0.015 + Math.sin(time * 0.7) * 0.01 : 0.005 + Math.sin(time * 2.2) * 0.008
  goalTarget.set(local.x, ground + press, local.z)
  goalAim.copy(up).negate()
  const twist = kind === 'abrade' ? Math.sin(time * 0.9) * 0.25 : kind === 'drill' ? 0 : Math.sin(time * 0.2) * 0.15
  return {
    target: goalTarget,
    aim: goalAim,
    tool: kind === 'proximity' ? 'watson' : 'drill',
    twist,
    speed: roverArmTuning.scienceSpeed,
    grit: scienceGrit[kind],
  }
}

const toolWorld = new Vector3()
const jetDir = new Vector3()
const scienceGrit: Record<RoverScienceKind, number> = { abrade: 1, drill: 0.5, proximity: 0 }

const sparkDir = new Vector3()

function emitArmEffects(rig: Rig, arm: Arm, goal: Goal, dt: number) {
  toolWorld.copy(arm.tools[goal.tool]).applyMatrix4(arm.joints[4].matrixWorld)
  const reached = toolWorld.distanceTo(goal.target) < 0.25
  if (goal.install) {
    if (goal.install.arc && arm.welder.reach >= 1) emitWeld(rig, arm.welder.tip.getWorldPosition(weldTip), dt)
    return
  }
  const elapsed = cleaningElapsed()
  if (elapsed != null) {
    if (elapsed < cleanTiming.blowStart) return
    // The jet: faint gas from the tool to the panel.
    const jet = particleTuning.airJet
    const panel = goalTarget.set(roverLive.panel.x, roverLive.panel.y, roverLive.panel.z)
    jetDir.copy(panel).sub(toolWorld)
    const span = jetDir.length()
    jetDir.normalize()
    for (let i = emitCount(jet.rate, dt, rig.jetCarry); i > 0; i -= 1) {
      emitParticle({
        x: toolWorld.x,
        y: toolWorld.y,
        z: toolWorld.z,
        vx: jetDir.x * jet.speed + (Math.random() - 0.5) * 0.6,
        vy: jetDir.y * jet.speed + (Math.random() - 0.5) * 0.6,
        vz: jetDir.z * jet.speed + (Math.random() - 0.5) * 0.6,
        life: Math.max(0.15, span / jet.speed) * 1.1,
        size: jet.size,
        grow: jet.grow,
        r: jet.colour.r,
        g: jet.colour.g,
        b: jet.colour.b,
        alpha: jet.alpha,
        drag: 0.2,
        rise: 0,
      })
    }
    // The dust coming off the panel, carried off by the jet and the wind.
    const blown = particleTuning.panelDust
    const dust = particleTuning.dust
    const amount = Math.max(0.15, roverLive.panelDust)
    for (let i = emitCount(blown.rate * amount, dt, rig.panelCarry); i > 0; i -= 1) {
      const spread = 0.22
      emitParticle({
        x: panel.x + (Math.random() - 0.5) * spread,
        y: panel.y + 0.02,
        z: panel.z + (Math.random() - 0.5) * spread,
        vx: jetDir.x * blown.speed + (Math.random() - 0.5) * 1.2,
        vy: 0.4 + Math.random() * 0.8,
        vz: jetDir.z * blown.speed + (Math.random() - 0.5) * 1.2,
        life: blown.life * (0.6 + Math.random() * 0.8),
        size: blown.size,
        grow: blown.grow,
        r: dust.r,
        g: dust.g,
        b: dust.b,
        alpha: blown.alpha,
        drag: 1.1,
        rise: -0.25,
      })
    }
    return
  }
  // Rock grit while the abrasion tool or the drill is down on the rock.
  const strength = goal.grit
  if (!reached || strength <= 0) return
  const grit = particleTuning.rockDust
  const dust = particleTuning.dust
  for (let i = emitCount(grit.rate * strength, dt, rig.dustCarry); i > 0; i -= 1) {
    const angle = Math.random() * Math.PI * 2
    emitParticle({
      x: goal.target.x + Math.cos(angle) * 0.05,
      y: goal.target.y + 0.02,
      z: goal.target.z + Math.sin(angle) * 0.05,
      vx: Math.cos(angle) * grit.speed,
      vy: 0.15 + Math.random() * 0.25,
      vz: Math.sin(angle) * grit.speed,
      life: grit.life * (0.6 + Math.random() * 0.8),
      size: grit.size,
      grow: grit.grow,
      r: dust.r * 1.05,
      g: dust.g * 1.02,
      b: dust.b,
      alpha: grit.alpha,
      drag: 1.5,
      rise: -0.05,
    })
  }
}

/** The welder's arc: a flickering glow at its tip and a shower of sparks. */
function emitWeld(rig: Rig, spot: Vector3, dt: number) {
  const { glow } = installFx
  const flicker = 0.5 + Math.random() * 0.5
  glow.visible = true
  glow.position.copy(spot)
  glow.scale.setScalar(0.03 + flicker * 0.025)
  ;(glow.material as MeshBasicMaterial).opacity = flicker * installTuning.weldLight * 0.5

  const sparks = installTuning.sparks
  const colour = installTuning.sparkColour
  for (let i = emitCount(sparks.rate, dt, rig.sparkCarry); i > 0; i -= 1) {
    sparkDir.set(Math.random() - 0.5, Math.random() * 0.8, Math.random() - 0.5).normalize()
    const speed = sparks.speed * (0.4 + Math.random())
    // Bright enough to read in daylight, and still glowing at dusk.
    const boost = 2.5
    emitParticle({
      x: spot.x,
      y: spot.y,
      z: spot.z,
      vx: sparkDir.x * speed,
      vy: sparkDir.y * speed,
      vz: sparkDir.z * speed,
      life: sparks.life * (0.5 + Math.random()),
      size: sparks.size * (0.6 + Math.random() * 0.8),
      grow: -0.7,
      r: colour.r * boost,
      g: colour.g * boost,
      b: colour.b * boost,
      alpha: 1,
      drag: 0.4,
      rise: -3.7,
    })
  }
  // A wisp of fume now and then.
  if (Math.random() < dt * 4) {
    emitParticle({
      x: spot.x,
      y: spot.y + 0.02,
      z: spot.z,
      vx: (Math.random() - 0.5) * 0.1,
      vy: 0.15,
      vz: (Math.random() - 0.5) * 0.1,
      life: 1.4,
      size: 0.03,
      grow: 3,
      r: 0.75,
      g: 0.72,
      b: 0.7,
      alpha: 0.18,
      drag: 1,
      rise: 0.05,
    })
  }
}


// ---------------------------------------------------------------------------
// IK. Everything below works in world space on the live joints, from the rest
// pose each time, then hands back the local rotations it found.

const S = new Vector3()
const U = new Vector3()
const E = new Vector3()
const W = new Vector3()
const P = new Vector3()
const wristGoal = new Vector3()
const horizontal = new Vector3()
const normal = new Vector3()
const a = new Vector3()
const b = new Vector3()
const solved = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()]
const azimuthQ = new Quaternion()
const reachAim = new Vector3()

function rotateWorld(joint: Object3D, axis: Vector3, angle: number) {
  if (!joint.parent || !Number.isFinite(angle) || Math.abs(angle) < 1e-7) return
  joint.parent.getWorldQuaternion(parentQ)
  tmpQ.setFromAxisAngle(axis, angle)
  // local' = parent⁻¹ · R · parent · local
  changeQ.copy(parentQ).invert().multiply(tmpQ).multiply(parentQ)
  joint.quaternion.premultiply(changeQ)
  joint.updateMatrixWorld(true)
}

function signedAngle(from: Vector3, to: Vector3, axis: Vector3): number {
  crossV.crossVectors(from, to)
  return Math.atan2(crossV.dot(axis), from.dot(to))
}

function inPlane(v: Vector3, axis: Vector3): Vector3 {
  return v.addScaledVector(axis, -v.dot(axis))
}

function worldOf(obj: Object3D, out: Vector3): Vector3 {
  return out.setFromMatrixPosition(obj.matrixWorld)
}

function setChain(arm: Arm, quats: readonly Quaternion[]) {
  arm.joints.forEach((joint, index) => joint.quaternion.copy(quats[index]))
  arm.joints[0].updateMatrixWorld(true)
}

const jointAt = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()]
const obstaclePack: { capsules: Capsule[]; spheres: ArmObstacles['spheres'][number][]; cylinders: ArmObstacles['cylinders'][number][]; boxes: ArmObstacles['boxes'][number][] } = {
  capsules: [],
  spheres: [],
  cylinders: [],
  boxes: [],
}
const localPack: { capsules: Capsule[]; spheres: ArmObstacles['spheres'][number][]; cylinders: ArmObstacles['cylinders'][number][]; boxes: ArmObstacles['boxes'][number][] } = {
  capsules: [],
  spheres: [],
  cylinders: [],
  boxes: [],
}
const mastBase = new Vector3()
const mastHead = new Vector3()
const invRoot = new Matrix4()
const localA = new Vector3()
const localB = new Vector3()
const headBox = new Box3()
const pathPose = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()]

function armCapsules(arm: Arm): Capsule[] {
  arm.joints.forEach((joint, index) => joint.getWorldPosition(jointAt[index]))
  const tool = toolWorld.copy(arm.tools.center).applyMatrix4(arm.joints[4].matrixWorld)
  const radii = roverArmTuning.clearance
  return [
    { a: jointAt[0], b: jointAt[1], r: radii.shoulder },
    { a: jointAt[1], b: jointAt[2], r: radii.upper },
    { a: jointAt[2], b: jointAt[3], r: radii.forearm },
    { a: jointAt[3], b: tool, r: radii.turret },
  ]
}

function capsuleInRoot(capsule: Capsule, inverse: Matrix4): Capsule {
  localA.set(capsule.a.x, capsule.a.y, capsule.a.z).applyMatrix4(inverse)
  localB.set(capsule.b.x, capsule.b.y, capsule.b.z).applyMatrix4(inverse)
  return {
    a: { x: localA.x, y: localA.y, z: localA.z },
    b: { x: localB.x, y: localB.y, z: localB.z },
    r: capsule.r,
  }
}

function roverObstacles(rig: Rig): ArmObstacles {
  const radii = roverArmTuning.clearance
  obstaclePack.capsules.length = 0
  obstaclePack.spheres.length = 0
  obstaclePack.cylinders.length = 0
  obstaclePack.boxes.length = 0
  if (rig.mast) {
    rig.mast.pan.getWorldPosition(mastBase)
    rig.mast.tilt.getWorldPosition(mastHead)
    obstaclePack.capsules.push({
      a: { x: mastBase.x, y: mastBase.y, z: mastBase.z },
      b: { x: mastHead.x, y: mastHead.y, z: mastHead.z },
      r: radii.mast,
    })
    headBox.setFromObject(rig.mast.head)
    obstaclePack.boxes.push({
      min: { x: headBox.min.x, y: headBox.min.y, z: headBox.min.z },
      max: { x: headBox.max.x, y: headBox.max.y, z: headBox.max.z },
    })
    obstaclePack.spheres.push({ c: { x: mastHead.x, y: mastHead.y, z: mastHead.z }, r: radii.head })
  }
  return obstaclePack
}

function roverLocalObstacles(includeBody: boolean): ArmObstacles {
  const radii = roverArmTuning.clearance
  localPack.capsules.length = 0
  localPack.spheres.length = 0
  localPack.cylinders.length = 0
  localPack.boxes.length = 0
  if (includeBody) {
    for (const box of roverArmTuning.bodyBoxes) localPack.boxes.push(box)
  }
  if (roverLive.padShare > 0.45) {
    localPack.cylinders.push({
      x: roverPadTuning.x,
      z: roverPadTuning.z,
      y0: roverPadTuning.baseY,
      y1: roverPadTuning.y + radii.padPad,
      r: roverPadTuning.radius,
    })
  }
  return localPack
}

function posePenetration(rig: Rig, arm: Arm): number {
  arm.joints[0].updateMatrixWorld(true)
  const world = armCapsules(arm)
  let hit = armPenetration(world, roverObstacles(rig))
  const includeBody = arm.out || arm.folding != null
  invRoot.copy(rig.root.matrixWorld).invert()
  hit += armPenetration(
    world.map((capsule) => capsuleInRoot(capsule, invRoot)),
    roverLocalObstacles(includeBody),
    true,
    false,
  )
  return hit
}

function pathClear(rig: Rig, arm: Arm, from: readonly Quaternion[], to: readonly Quaternion[]): boolean {
  for (let step = 1; step <= 6; step += 1) {
    const t = step / 6
    from.forEach((q, index) => pathPose[index].copy(q).slerp(to[index], t))
    setChain(arm, pathPose)
    if (posePenetration(rig, arm) > 1e-4) {
      setChain(arm, arm.current)
      return false
    }
  }
  setChain(arm, arm.current)
  return true
}

function liftGoal(goal: Goal, height: number): Goal {
  return { ...goal, target: goal.target.clone().addScaledVector(up, height) }
}

/** Real seconds a lower lift must stay clear before the arm drops back to it. */
const liftDropSeconds = 1.5
const liftPose = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()]

function clockSeconds(): number {
  return performance.now() / 1000
}

/** Total lift over the goal at a lift level: 0.12 m, then 0.1 m more each level. */
function liftHeight(level: number): number {
  let height = 0
  for (let k = 0; k < level; k += 1) height += 0.12 + k * 0.1
  return height
}

/**
 * Solve the arm onto a goal, lifting it over the deck, pad and head while the pose
 * still clips (pad jobs may rise further than science). With a memo the result is
 * steady from frame to frame: the elbow keeps its bend unless the other is clearly
 * better, the lift only rises at once and drops back a level only after the lower
 * one has stayed clear a while. What clipping is left is accepted, not fought.
 */
function solveArm(rig: Rig, arm: Arm, goal: Goal, memo?: SolveMemo): Quaternion[] {
  const limit = goal.tool === 'center' ? 4 : 2
  let level = memo ? Math.min(memo.lift, limit) : 0
  let hit = solvePose(rig, arm, level === 0 ? goal : liftGoal(goal, liftHeight(level)), memo)
  while (hit > 1e-4 && level < limit) {
    level += 1
    hit = solvePose(rig, arm, liftGoal(goal, liftHeight(level)), memo)
  }
  if (memo) {
    if (level > 0 && level === memo.lift) {
      // Kept at this lift: is the one below clear now, and has it been for a while?
      arm.joints.forEach((joint, index) => liftPose[index].copy(joint.quaternion))
      const pick = memo.pick
      const lowerHit = solvePose(rig, arm, level === 1 ? goal : liftGoal(goal, liftHeight(level - 1)), memo)
      const t = clockSeconds()
      if (lowerHit <= 1e-4) {
        memo.lowerClearSince ??= t
        if (t - memo.lowerClearSince >= liftDropSeconds) {
          level -= 1
          memo.lowerClearSince = null
        }
      } else memo.lowerClearSince = null
      if (level === memo.lift) {
        memo.pick = pick
        setChain(arm, liftPose)
      }
    } else memo.lowerClearSince = null
    memo.lift = level
  }
  arm.joints.forEach((joint, index) => solved[index].copy(joint.quaternion))
  setChain(arm, arm.current)
  return solved
}

/** One IK solve onto `goal`, leaving the joints posed; returns how far the pose clips. */
function solvePose(rig: Rig, arm: Arm, goal: Goal, memo?: SolveMemo): number {
  const [shoulder, upper, elbow, wrist, turret] = arm.joints
  setChain(arm, arm.rest)
  const toolLocal = arm.tools[goal.tool]
  const toolPoint = (out: Vector3) => out.copy(toolLocal).applyMatrix4(turret.matrixWorld)
  const toolReach = toolPoint(P).distanceTo(worldOf(wrist, W))
  wristGoal.copy(goal.target).addScaledVector(goal.aim, -toolReach)

  // Swing the whole arm round to face the goal.
  worldOf(shoulder, S)
  a.copy(worldOf(elbow, E)).sub(S)
  b.copy(wristGoal).sub(S)
  rotateWorld(shoulder, up, signedAngle(inPlane(a, up), inPlane(b, up), up))
  azimuthQ.copy(shoulder.quaternion)

  worldOf(upper, U)
  const L1 = worldOf(elbow, E).distanceTo(U)
  const L2 = worldOf(wrist, W).distanceTo(E)
  let D = wristGoal.distanceTo(U)
  const maxD = (L1 + L2) * 0.97
  const minD = Math.abs(L1 - L2) + 0.05
  if (D > maxD) {
    // Out of reach: stretch toward it and point the tool at it from there.
    wristGoal.sub(U).multiplyScalar(maxD / D).add(U)
    D = maxD
    reachAim.copy(goal.target).sub(wristGoal).normalize()
    goal = { ...goal, aim: reachAim }
  } else if (D < minD) {
    wristGoal.sub(U).multiplyScalar(minD / Math.max(D, 1e-4)).add(U)
    D = minD
  }

  horizontal.copy(wristGoal).sub(S)
  inPlane(horizontal, up)
  if (horizontal.lengthSq() < 1e-6) horizontal.set(0, 0, -1).applyQuaternion(rootQ)
  horizontal.normalize()
  normal.crossVectors(up, horizontal).normalize()

  // Elbow: try both bends (and both ways round from the folded rest) and keep the one that lands highest.
  const wanted = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2))))
  const restBend = a.copy(U).sub(worldOf(elbow, E)).angleTo(b.copy(worldOf(wrist, W)).sub(E))
  let best: { angle: number; error: number; height: number; hit: number; pick: number } | null = null
  let kept: { angle: number; error: number; hit: number } | null = null
  const angles = [wanted - restBend, restBend - wanted, wanted + restBend, -(wanted + restBend)]
  for (let pick = 0; pick < angles.length; pick += 1) {
    const angle = angles[pick]
    resetAfterAzimuth(arm)
    rotateWorld(elbow, normal, angle)
    alignUpper(upper, wrist)
    a.copy(toolPoint(P)).sub(worldOf(wrist, W))
    b.copy(goal.aim)
    rotateWorld(wrist, normal, signedAngle(inPlane(a, normal), inPlane(b, normal), normal))
    a.copy(toolPoint(P)).sub(worldOf(wrist, W)).normalize()
    rotateWorld(turret, a, goal.twist)
    const error = worldOf(wrist, W).distanceTo(wristGoal)
    const height = worldOf(elbow, E).dot(up)
    const hit = posePenetration(rig, arm)
    const clear = hit <= 1e-4
    const bestClear = best != null && best.hit <= 1e-4
    if (
      !best ||
      (clear && !bestClear) ||
      (clear === bestClear && error < 0.04 && (best.error >= 0.04 || (hit < best.hit - 1e-4) || (Math.abs(hit - best.hit) <= 1e-4 && height > best.height))) ||
      (clear === bestClear && best.error >= 0.04 && (hit < best.hit - 1e-4 || (Math.abs(hit - best.hit) <= 1e-4 && error < best.error)))
    ) {
      best = { angle, error, height, hit, pick }
    }
    if (pick === memo?.pick) kept = { angle, error, hit }
  }
  // Keep last frame's bend while it still reaches and clips little more than the best:
  // swapping bends mid-move swings the whole arm.
  let angle = best?.angle ?? 0
  if (best && kept && kept.error < 0.04 && kept.hit <= best.hit + roverArmTuning.keepBendSlack) angle = kept.angle
  else if (memo && best) memo.pick = best.pick
  resetAfterAzimuth(arm)
  rotateWorld(elbow, normal, angle)
  alignUpper(upper, wrist)

  // Wrist: point the chosen tool along the aim, then twist the turret.
  a.copy(toolPoint(P)).sub(worldOf(wrist, W))
  b.copy(goal.aim)
  rotateWorld(wrist, normal, signedAngle(inPlane(a, normal), inPlane(b, normal), normal))
  a.copy(toolPoint(P)).sub(worldOf(wrist, W)).normalize()
  rotateWorld(turret, a, goal.twist)

  return posePenetration(rig, arm)

  function resetAfterAzimuth(armToReset: Arm) {
    armToReset.joints.forEach((joint, index) => joint.quaternion.copy(index === 0 ? azimuthQ : armToReset.rest[index]))
    armToReset.joints[0].updateMatrixWorld(true)
  }

  function alignUpper(upperJoint: Object3D, wristJoint: Object3D) {
    a.copy(worldOf(wristJoint, W)).sub(U)
    b.copy(wristGoal).sub(U)
    rotateWorld(upperJoint, normal, signedAngle(inPlane(a, normal), inPlane(b, normal), normal))
  }
}
