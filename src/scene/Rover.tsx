import { useGLTF } from '@react-three/drei'
import { useFrame, useThree } from '@react-three/fiber'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  AdditiveBlending,
  Box3,
  CircleGeometry,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshPhysicalMaterial,
  Object3D,
  PropertyBinding,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three'
import { campaignTuning } from '../config/campaign.ts'
import { percyPartsReach, shadowLayers } from '../config/graphics.ts'
import { armJoints, modelFiles, modelUrl } from '../config/models.ts'
import { useFlightHud } from './hud.ts'
import { particleTuning } from '../config/particles.ts'
import { dustyMastTuning } from '../config/rotorWash.ts'
import {
  cleanTiming,
  gripperTuning,
  installAreas,
  installTuning,
  roverAntennaTuning,
  roverArmTuning,
  roverChassisTuning,
  roverLedTuning,
  joyTuning,
  roverMastTuning,
  roverPadTuning,
  roverScienceMotion,
  roverTuning,
} from '../config/rover.ts'
import { planets } from '../config/skyBodies.ts'
import { timeTuning } from '../config/time.ts'
import { roverWheels, terrainTuning } from '../config/tuning.ts'
import { armPenetration, type ArmObstacles, type Capsule } from '../game/armClearance.ts'
import { mosaicFrame, nodAngle, watchGinny, type GinnyWatch } from '../game/mastLook.ts'
import { installHold, weldSpot } from '../game/installWork.ts'
import { approach, smooth, stepServo, stepSpring, type Servo, type Spring } from '../game/motion.ts'
import { stuckTry } from '../game/rockerBogie.ts'
import { percyRests, roverActivity } from '../game/rover.ts'
import { scienceMotion, type ScienceMotion } from '../game/scienceMotion.ts'
import { planetAt } from '../game/skyBodies.ts'
import { clockAt } from '../game/time.ts'
import { terrainHeight } from '../game/terrain.ts'
import type { Vec3 } from '../game/vec.ts'
import { currentStorm, type Campaign } from '../game/campaign.ts'
import { useCampaign } from '../state/campaign.ts'
import { stormLook } from '../config/storm.ts'
import { percyWaitsOut, stormCoat } from '../game/storm.ts'
import { landingLive, landingOn } from './landing.ts'
import { createDustCoat, wearCoat, type DustCoat } from './dustCoat.ts'
import { joyMoves, noJoy, stepJoy, type Joy } from '../game/joy.ts'
import { giftId } from '../config/gift.ts'
import { animateDustyMast, createDustyMast, type DustyMast } from './dustyMast.ts'
import { emitCount, emitParticle } from './particlePool.ts'
import { armPathAt, armPathJoints, planArmPath, type ArmChain, type ArmPath, type ArmPlan } from '../game/armPath.ts'
import { animateGripper, createGripper, type Gripper } from './gripper.ts'
import { animateWelder, createWelder, weldFrame, type Welder } from './welder.ts'
import { carriedPart, type CarriedPart } from './upgradeParts.ts'
import { cleaningElapsed, handOverGrip, installing, markArmReached, roverLive, roverTaskHeld } from './roverRig.ts'
import { animateChargeArm, createChargeArm, type ChargeArm } from './chargeArm.ts'
import { poseChassis, rigChassis, type Chassis, type ChassisDrive } from './roverChassis.ts'
import { animateDeckPad, fitDeckPad, type DeckPad } from './deckPad.ts'
import { fitDeployArm, type DeployArm } from './deployArm.ts'
import { markCraftShadows } from './craftShadows.ts'
import { drawTogether, type DrawnTogether } from './drawTogether.ts'
import { heldObjects, joinRigid } from './joinRigid.ts'
import { softGlow } from './glow.ts'
import { reportLoading } from '../state/loading.ts'

const perseveranceUrl = modelUrl(modelFiles.perseverance)
const deckPadUrl = modelUrl(modelFiles.deckPad)
const ginnyPartsUrl = modelUrl(modelFiles.ginnyParts)
useGLTF.preload(perseveranceUrl)
useGLTF.preload(deckPadUrl)
useGLTF.preload(ginnyPartsUrl)

/**
 * Percy. The suspension and the wheels are hung on bones at load (roverChassis.ts), so
 * the rocker-bogie, the steering forks and the wheels follow the ground and the track, and
 * the body leans a little as it sets off and stops. The arm is posed by a small IK:
 * stowed while driving, down on the rock at a science stop, reaching for
 * Ginny's panel when it blows the dust off, and holding a new part on Ginny
 * with its gripper while its welder joins it on. The mast is stood up at load; its head
 * watches Ginny when she is close or on her way in or out, takes pictures round the rock
 * it works, and glances round the plain otherwise. The high-gain antenna follows Earth. Ginny lands on the pad on its rear deck
 * (deckPad.ts), which folds away while she is far off; the arm reaches back to her there.
 */
export function Rover() {
  const { scene } = useGLTF(perseveranceUrl)
  const { scene: padParts } = useGLTF(deckPadUrl)
  const { scene: ginnyParts } = useGLTF(ginnyPartsUrl)
  useEffect(() => reportLoading('percy'), [])
  const world = useThree((state) => state.scene)
  const together = useRef<DrawnTogether | null>(null)
  const rig = useMemo(() => rigFor(scene, padParts), [scene, padParts])
  useLayoutEffect(() => {
    markCraftShadows(scene, shadowLayers.percy)
    const drawn = drawTogether(scene, { layer: shadowLayers.percy, shadowLayer: shadowLayers.percyShadow, reach: percyPartsReach })
    together.current = drawn
    return () => {
      drawn.dispose()
      together.current = null
    }
  }, [scene, rig])
  // The gripper brings copies of Ginny's own parts.
  useEffect(() => {
    carry.library = ginnyParts
  }, [ginnyParts])
  // The weld glow, the part being carried and the LEDs live in world space, outside the rover's moving group.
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
    together.current?.follow()
  })
  return <primitive object={scene} />
}

/* The welder's arc. Shared, since there is one Percy. */

const installFx = (() => {
  const group = new Group()
  group.name = 'install_fx'
  const glow = new Mesh(new SphereGeometry(1, 16, 12), softGlow('#d8e6ff'))
  glow.visible = false
  glow.renderOrder = 3
  group.add(glow)
  return { group, glow }
})()

/* The part in the gripper's fingers, until Drone.tsx draws it going onto Ginny. */

const carry: { library: Object3D | null; id: string | null; part: CarriedPart | null; copy: Object3D | null } = { library: null, id: null, part: null, copy: null }

/** The part for `id`, or null to put it away. */
function carried(id: string | null): CarriedPart | null {
  if (carry.id === id || !carry.library) return carry.part
  carry.copy?.removeFromParent()
  carry.id = id
  carry.part = id ? carriedPart(carry.library, id) : null
  carry.copy = carry.part?.object.clone(true) ?? null
  if (carry.copy) {
    markCraftShadows(carry.copy, shadowLayers.percy)
    installFx.group.add(carry.copy)
  }
  return carry.part
}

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

type Arm = {
  joints: Object3D[]
  rest: Quaternion[]
  /** Tool points in the turret's own frame. */
  tools: { drill: Vector3; watson: Vector3; center: Vector3 }
  /** Which way each instrument looks out of the turret, in the turret's frame. The middle has none: it points on from the wrist. */
  faces: { drill: Vector3; watson: Vector3; center: null }
  /** The coring bit, and its place and angle as modelled. */
  bit: { node: Object3D; rest: Quaternion; at: Vector3; turn: number; speed: number } | null
  /** Real seconds the tool has been on the rock of this science stop. */
  working: number
  science: ScienceMotion
  cable: Object3D | null
  /** The sample gripper on the turret (gripper.ts). */
  gripper: Gripper
  welder: Welder
  /** Where the gripper is working on Ginny, in her frame, gliding from hold to hold; null when it is not. */
  hold: Vector3 | null
  /** Smoothed pose the joints are actually in. */
  current: Quaternion[]
  /** Off its stow: working, or on the way there or back. */
  out: boolean
  /** Joint speed of the last job, rad/s. */
  speed: number
  /** The stowed arm as plain geometry, for planning a move (game/armPath.ts), and each joint's axis in its own frame. */
  chain: ArmChain
  axes: Vector3[]
  /** Angles the first four joints are at, radians from the stow. */
  angles: number[]
  /** What the arm was last sent to do: a job (jobKey), 'ready' or 'stow'. */
  route: string
  /** The move being worked out, a little each frame, or null. */
  plan: ArmPlan | null
  /** The move under way, or the last one made, and how far along it the arm is, radians of its busiest joint. */
  move: ArmMove | null
  /** Elbow pick and lift kept from frame to frame for the job. */
  goalMemo: SolveMemo
}

/** A planned move, with the distance covered at even steps along the curve, and the turret's twist at each end. */
type ArmMove = { path: ArmPath; reached: Float32Array; at: number; from: string; to: string; twist: [Quaternion, Quaternion] }

/** Kept between solves of one goal so the elbow and lift do not flip between frames. */
type SolveMemo = { pick: number | null; lift: number; lowerClearSince: number | null }

function freshMemo(): SolveMemo {
  return { pick: null, lift: 0, lowerClearSince: null }
}

type Mast = {
  /** Folds the whole mast down onto the deck, as it is for the landing; `up` is it standing. */
  hinge: Object3D
  up: Quaternion
  /** Turns the head about the mast's long axis (its own y). */
  pan: Object3D
  /** Tips the head up and down about the elevation axle (its own y). */
  tilt: Object3D
  /** The camera head itself: Mastcam-Z, NavCams and the housing. */
  head: Object3D
  /** The dust a storm leaves on it. */
  dusty: DustyMast
  panRest: Quaternion
  tiltRest: Quaternion
  /** The camera face's direction in each joint's own frame, with both angles at zero. */
  facePan: Vector3
  faceTilt: Vector3
  /** Angles and speeds of the two motors. */
  panServo: Servo
  tiltServo: Servo
  /** Where the idle head is looking, in the rover's frame, and when it picks somewhere new. */
  glance: Vector3
  glanceAt: number
  /** Frames left of a panorama, the way it turns, and the bearing it is at, radians. */
  panorama: { left: number; way: number; bearing: number }
  lastDistance: number
  ginny: GinnyWatch
  /** Seconds at this rock, for the pictures round it. */
  atRock: number
  /** Seconds into a nod, or past its end; and whether Percy was busy with Ginny last frame. */
  nod: number
  helping: boolean
  held: boolean
  /** Which way the tilt motor turns to look down: 1 or -1. */
  dips: number
  /** While busy: looking at Ginny until glimpseUntil, and not again before nextGlimpse. */
  glimpseUntil: number
  nextGlimpse: number
}

/** Seconds after the last turn in place that the wheels stay steered for it, and how fast they steer, blend per second. */
const turnHoldSeconds = 0.4
const turnSteerRate = 2.5

type Antenna = { node: Object3D; rest: Quaternion; servo: Servo; goal: number; nextAt: number }

type Rig = {
  root: Object3D
  chassis: Chassis | null
  /** What the running gear was last given, reused every frame. */
  drive: ChassisDrive
  /** Where along the route, and how far turned in place, it was last frame. */
  last: { distance: number; turnSpin: number }
  /** Glad to have Ginny back. */
  joy: Joy
  /** The body's lean on its suspension, radians, and Percy's own speed, m/s, smoothed. */
  lean: Spring
  speed: number
  /** How far the stuck wheel has dug in, 0..1, and seconds it has been stuck. */
  dug: number
  stuckFor: number
  arm: Arm | null
  /** The pad charger that rises from the hub (chargeArm.ts). */
  chargeArm: ChargeArm
  /** Ginny's landing pad, folding away and fanning out (deckPad.ts). */
  deckPad: DeckPad
  /** The arm under the belly that set Ginny down, folded away since (deployArm.ts). */
  deployArm: DeployArm
  mast: Mast | null
  /** The dust a storm leaves on all of it. */
  coat: DustCoat
  antenna: Antenna | null
  dustCarry: { value: number }
  jetCarry: { value: number }
  panelCarry: { value: number }
  sparkCarry: { value: number }
  wheelCarry: { value: number }
  slipCarry: { value: number }
}

function rigFor(root: Object3D, padParts: Object3D): Rig {
  const cached = root.userData.percyRig as Rig | undefined
  if (cached) return cached
  root.updateMatrixWorld(true)
  plainGlass(root)
  const rig: Rig = {
    root,
    chassis: rigChassis(root),
    drive: { driven: 0, turned: 0, curvature: 0, turnBlend: 0, offsets: [0, 0, 0, 0, 0, 0], lean: 0, slip: [0, 0, 0, 0, 0, 0] },
    last: { distance: roverLive.distance + landingLive.rolled, turnSpin: roverLive.turnSpin },
    joy: noJoy,
    lean: { at: 0, speed: 0 },
    speed: 0,
    dug: 0,
    stuckFor: 0,
    arm: rigArm(root),
    chargeArm: createChargeArm(root, padParts),
    // Ginny's landing pad on the rear deck.
    deckPad: fitDeckPad(root, padParts),
    deployArm: fitDeployArm(root),
    mast: rigMast(root),
    coat: createDustCoat(root, stormLook.coat.percy),
    antenna: rigAntenna(root),
    dustCarry: { value: 0 },
    jetCarry: { value: 0 },
    panelCarry: { value: 0 },
    sparkCarry: { value: 0 },
    wheelCarry: { value: 0 },
    slipCarry: { value: 0 },
  }
  // Whatever the rig holds may move. The rest is joined up, to draw in far fewer calls.
  const held = heldObjects(rig)
  joinRigid(root, held)
  wearCoat(root, rig.coat)
  root.userData.percyRig = rig
  return rig
}

/**
 * The model's lenses and covers are refracting glass, and drawing any of it makes the renderer
 * copy the whole screen twice a frame. They are a few centimetres across, so clear glass with
 * the same reflections does.
 */
function plainGlass(root: Object3D) {
  root.traverse((child) => {
    if (!(child instanceof Mesh)) return
    for (const material of [child.material].flat()) {
      if (!(material instanceof MeshPhysicalMaterial) || material.transmission === 0) continue
      material.transmission = 0
      material.transparent = true
      material.opacity = 0.3
      material.depthWrite = false
    }
  })
}

/** A node by its name in the file. The loader drops dots from names (arm.001 becomes arm001), so try both. */
function nodeNamed(root: Object3D, name: string): Object3D | undefined {
  return root.getObjectByName(name) ?? root.getObjectByName(PropertyBinding.sanitizeNodeName(name))
}

/** obj's transform relative to root, whether or not root sits in a scene yet. */
function relativeMatrix(root: Object3D, obj: Object3D): Matrix4 {
  return new Matrix4().copy(root.matrixWorld).invert().multiply(obj.matrixWorld)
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
  const turretBox = new Box3().setFromObject(turret)
  const centreWorld = turretBox.getCenter(new Vector3())
  const center = centreWorld.applyMatrix4(new Matrix4().copy(root.matrixWorld).invert()).applyMatrix4(toTurret)
  // The gripper points the way the arm aims its middle: straight on from the wrist.
  const ahead = center.clone().sub(new Vector3().setFromMatrixPosition(relativeMatrix(root, wrist)).applyMatrix4(toTurret))
  const metres = new Vector3().setFromMatrixScale(relativeMatrix(root, turret)).x
  const across = turretBox.getSize(new Vector3())
  const exit = Math.min(across.x, across.y, across.z) / 2
  const geometry = armGeometry(root, chain, center)
  return {
    joints: chain,
    rest: chain.map((joint) => joint.quaternion.clone()),
    tools: { drill: faceOf(turret, 'corring_drill', drillFace, center), watson: faceOf(turret, 'WATSON', watsonFace, center), center },
    faces: { drill: drillFace, watson: watsonFace, center: null },
    bit: rigBit(root),
    working: 0,
    science: { height: 0, feed: 0, spin: 0, grit: 0, puff: false },
    cable: root.getObjectByName('arm_cable_etc') ?? null,
    gripper: createGripper(turret, center, ahead, metres, exit),
    welder: createWelder(turret, center, ahead, metres, exit),
    hold: null,
    current: chain.map((joint) => joint.quaternion.clone()),
    out: false,
    speed: roverArmTuning.scienceSpeed,
    ...geometry,
    angles: [0, 0, 0, 0],
    route: 'stow',
    plan: null,
    move: null,
    goalMemo: freshMemo(),
  }
}

/** The turret's instruments look out from its sides: the coring drill along its z, WATSON along its x. */
const drillFace = new Vector3(0, 0, 1)
const watsonFace = new Vector3(1, 0, 0)

/**
 * Where an instrument meets the rock, in the turret's frame: straight out from its middle,
 * level with its front. The drill's front is the pair of prongs that stand on the rock
 * either side of the bit, which are part of the turret itself.
 */
function faceOf(turret: Object3D, name: string, face: Vector3, fallback: Vector3): Vector3 {
  const node = turret.getObjectByName(name)
  if (!node) return fallback
  const toTurret = new Matrix4().copy(turret.matrixWorld).invert()
  const point = new Vector3()
  const bounds = (of: Object3D) => {
    const box = new Box3()
    of.traverse((child) => {
      if (!(child instanceof Mesh)) return
      const position = child.geometry.getAttribute('position')
      const local = new Matrix4().multiplyMatrices(toTurret, child.matrixWorld)
      for (let i = 0; i < position.count; i += 1) box.expandByPoint(point.fromBufferAttribute(position, i).applyMatrix4(local))
    })
    return box
  }
  const front = bounds(face === drillFace ? turret : node).max.dot(face)
  const middle = bounds(node).getCenter(new Vector3())
  return middle.addScaledVector(face, front - middle.dot(face))
}

/** The coring bit, with a spindle behind it that shows as it is fed out. */
function rigBit(root: Object3D): Arm['bit'] {
  const node = root.getObjectByName('corring_drill')
  if (!node) return null
  let metal: Mesh['material'] | null = null
  node.traverse((child) => {
    if (child instanceof Mesh) metal ??= child.material
  })
  if (metal) {
    const { radius, length } = roverScienceMotion.spindle
    const spindle = new Mesh(new CylinderGeometry(radius, radius, length, 14).rotateX(Math.PI / 2), metal)
    spindle.position.z = -length / 2
    node.add(spindle)
  }
  return { node, rest: node.quaternion.clone(), at: node.position.clone(), turn: 0, speed: 0 }
}

/** The stowed arm in the rover's frame. It turns about the rover's up at the shoulder, and about one level axis at the rest. */
function armGeometry(root: Object3D, joints: Object3D[], center: Vector3): { chain: ArmChain; axes: Vector3[] } {
  const inRoot = joints.map((joint) => relativeMatrix(root, joint))
  const pivots = inRoot.map((matrix) => new Vector3().setFromMatrixPosition(matrix))
  const out = pivots[elbowIndex].clone().sub(pivots[0]).setY(0).normalize()
  const upward = new Vector3(0, 1, 0)
  const hinge = new Vector3().crossVectors(upward, out)
  const turns = [upward, hinge, hinge, hinge]
  const plain = (v: Vector3) => ({ x: v.x, y: v.y, z: v.z })
  const { shoulder, upper, forearm } = roverArmTuning.clearance
  const { turret } = roverArmTuning.moveClearance
  return {
    chain: {
      pivots: pivots.slice(0, armPathJoints).map(plain),
      axes: turns.map(plain),
      tool: plain(center.clone().applyMatrix4(inRoot[4])),
      radii: { shoulder, upper, forearm, turret },
      limits: roverArmTuning.limits,
    },
    axes: turns.map((axis, index) => axis.clone().applyQuaternion(new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(inRoot[index])).invert())),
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
  // The tilt motor's axis points out of either side of the mast: which way round looks down?
  const faceTilt = inFrame(tilt)
  const tipped = faceTilt.clone().applyAxisAngle(yAxis, 0.1)
  const turn = new Quaternion().setFromRotationMatrix(new Matrix4().extractRotation(relativeMatrix(root, tilt)))
  const dips = tipped.applyQuaternion(turn).y < 0 ? 1 : -1
  return {
    hinge,
    up: hinge.quaternion.clone(),
    pan,
    tilt,
    head,
    dusty: createDustyMast(head),
    panRest: pan.quaternion.clone(),
    tiltRest: tilt.quaternion.clone(),
    facePan: inFrame(pan),
    faceTilt,
    panServo: { at: 0, speed: 0 },
    tiltServo: { at: 0, speed: 0 },
    glance: new Vector3(0, 0, -8),
    glanceAt: 0,
    panorama: { left: 0, way: 1, bearing: 0 },
    lastDistance: 0,
    ginny: { until: 0, landed: true, distance: Number.POSITIVE_INFINITY, closing: 0 },
    atRock: 0,
    nod: Number.POSITIVE_INFINITY,
    helping: false,
    held: false,
    dips,
    glimpseUntil: 0,
    nextGlimpse: 0,
  }
}

function rigAntenna(root: Object3D): Antenna | null {
  const node = nodeNamed(root, 'antenna_hg')
  return node ? { node, rest: node.quaternion.clone(), servo: { at: 0, speed: 0 }, goal: 0, nextAt: 4 } : null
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
  animateJoy(rig, dt)
  animateWheels(rig, dt)
  if (rig.arm) animateArm(rig, rig.arm, dt, time)
  else ledFx.group.visible = false
  animateChargeArm(rig.chargeArm, rig.root, dt, time)
  animateDeckPad(rig.deckPad, dt)
  rig.coat.amount.value = stormCoat(useCampaign.getState().live.storms, useCampaign.getState().live.absSeconds)
  if (rig.mast) animateMast(rig, rig.mast, dt, time)
  if (rig.antenna) animateAntenna(rig, rig.antenna, dt, time)
}

/** Once Ginny is back from the vent, Percy makes a fuss of Ginny. */
function animateJoy(rig: Rig, dt: number) {
  const { live } = useCampaign.getState()
  const { craft, percy } = roverLive
  const before = rig.joy.at
  rig.joy = stepJoy(rig.joy, {
    gifted: live.owned.includes(giftId),
    free: !roverTaskHeld() && !putAway(live) && live.rover.stuck == null,
    distance: Math.hypot(craft.x - percy.x, craft.y - percy.y, craft.z - percy.z),
    dt,
  })
  const { at } = rig.joy
  if (at != null) for (const chirp of joyTuning.chirps) if (at >= chirp && (before ?? 0) < chirp) roverLive.chirps += 1
}

const yAxis = new Vector3(0, 1, 0)
const headAt = new Vector3()
const lookAt = new Vector3()
const inJoint = new Vector3()
const toJoint = new Matrix4()
const turnQ = new Quaternion()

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
  const { live } = useCampaign.getState()
  animateDustyMast(mast.dusty, live, dt)
  const tuning = roverMastTuning
  // Folded for the landing, and still while it comes up.
  mast.hinge.quaternion.copy(mast.up).multiply(turnQ.setFromAxisAngle(yAxis, (landingLive.mast - 1) * tuning.deployAngle))
  if (landingLive.mast < 1) {
    mast.pan.quaternion.copy(mast.panRest)
    mast.tilt.quaternion.copy(mast.tiltRest)
    return
  }
  mast.pan.parent?.updateWorldMatrix(true, false)
  mast.tilt.getWorldPosition(headAt)
  const craft = roverLive.craft
  lookAt.set(craft.x, craft.y + tuning.lookHeight, craft.z)
  const range = live.owned.includes(giftId) ? joyTuning.watchRange : tuning.watchRange
  const near = headAt.distanceTo(lookAt) < range && (!landingOn() || landingLive.watching)
  roverLive.mastWatching = near
  // She is lifting off or coming in to land: worth a look, whatever it is doing.
  const event = watchGinny(mast.ginny, { landed: roverLive.ginnyLanded, distance: headAt.distanceTo(lookAt), time, dt })
  const driving = Math.abs(roverLive.distance - mast.lastDistance) > 1e-4
  mast.lastDistance = roverLive.distance
  // Working a rock (not set aside for Ginny) or driving is a job: Ginny only gets a glimpse.
  const working = roverActivity(live.rover) != null && !roverTaskHeld()
  let watching = false
  if (!near) {
    // Out of range: she gets a fresh look as soon as she comes back.
    mast.glimpseUntil = 0
    mast.nextGlimpse = 0
  } else if (!working && !driving) {
    watching = true
  } else if (!event) {
    if (time >= mast.nextGlimpse) {
      mast.glimpseUntil = time + tuning.glimpseSeconds
      mast.nextGlimpse =
        mast.glimpseUntil + tuning.glimpseGap.min + Math.random() * (tuning.glimpseGap.max - tuning.glimpseGap.min)
    }
    watching = time < mast.glimpseUntil
  }
  const glad = joyMoves(rig.joy.at)
  watching ||= event || rig.joy.at != null
  mast.atRock = working ? mast.atRock + dt : 0
  if (!watching && working) {
    // Watch the arm's work on the rock in front, and take pictures round it.
    const spot = roverArmTuning.workSpot
    const frame = mosaicFrame(mast.atRock)
    lookAt.set(spot.x + (frame?.x ?? 0), 0, spot.z + (frame?.z ?? 0)).applyMatrix4(rig.root.matrixWorld)
  } else if (!watching) {
    if (time >= mast.glanceAt) pickGlance(mast, driving, time)
    lookAt.copy(mast.glance).applyMatrix4(rig.root.matrixWorld)
  }
  if (roverLive.mastFaceAhead) {
    // About to set off again: look straight down the track first.
    watching = false
    lookAt.set(0, 0, -tuning.glanceDistance.max).applyMatrix4(rig.root.matrixWorld)
  }
  // Put away, unless Ginny needs it: she is coming or going at night, it is working on her, or its cameras are to be blown clean.
  const busy = roverTaskHeld() || roverLive.mastFaceAhead || live.rover.stuck === dustyMastTuning.mission
  const resting = putAway(live) && !busy && (percyWaitsOut(currentStorm(live)) || !event)
  if (resting) {
    watching = false
    lookAt.set(0, 0, -tuning.glanceDistance.max).applyMatrix4(rig.root.matrixWorld)
  }
  const speed = watching ? tuning.trackSpeed : tuning.glanceSpeed

  // Pan first, measured with the head level, then tilt with the pan applied.
  mast.pan.quaternion.copy(mast.panRest)
  mast.tilt.quaternion.copy(mast.tiltRest)
  const { panServo, tiltServo } = mast
  const wantPan = panServo.at + wrapAngle(aimAngle(mast.pan, mast.facePan, lookAt) - panServo.at)
  stepServo(panServo, wantPan, speed, tuning.accel, dt)
  mast.pan.quaternion.multiply(turnQ.setFromAxisAngle(yAxis, panServo.at + glad.shake))
  // The tilt joint is measured in the panned frame, so carry the pan down to it first.
  mast.pan.updateMatrixWorld(true)
  const wantTilt = resting ? mast.dips * tuning.rest.tilt : Math.min(tuning.tiltLimit, Math.max(-tuning.tiltLimit, aimAngle(mast.tilt, mast.faceTilt, lookAt)))
  stepServo(tiltServo, wantTilt, speed, tuning.accel, dt)
  // Done with Ginny, sample or repair in hand, the head dips to her. The mast sways with the body as well.
  const helping = roverLive.tubeHeld || installing() != null || cleaningElapsed() != null
  if (roverLive.tubeHeld && !mast.held) mast.nod = 0
  else if (mast.helping && !helping && near) mast.nod = 0
  mast.held = roverLive.tubeHeld
  mast.helping = helping && !roverLive.tubeHeld
  mast.nod += dt
  const sway = nodAngle(mast.nod) + glad.nod - rig.lean.at * roverChassisTuning.lean.mast
  mast.tilt.quaternion.multiply(turnQ.setFromAxisAngle(yAxis, tiltServo.at + sway * mast.dips))
  mast.pan.updateMatrixWorld(true)
  roverLive.mastAhead =
    roverLive.mastFaceAhead && Math.abs(wantPan - panServo.at) < 0.12 && Math.abs(wantTilt - tiltServo.at) < 0.12
  roverLive.mastSpeed = Math.abs(panServo.speed) + Math.abs(tiltServo.speed)
}

/** Percy is put away for a storm or the night. */
function putAway(live: Campaign): boolean {
  return percyRests(live.absSeconds, currentStorm(live))
}

/** Somewhere new on the ground to look: mostly ahead while driving, anywhere round the front otherwise, now and then a panorama. */
function pickGlance(mast: Mast, driving: boolean, time: number) {
  const tuning = roverMastTuning
  const { panorama } = mast
  const far = tuning.glanceDistance.max
  if (driving) panorama.left = 0
  else if (panorama.left === 0 && Math.random() < tuning.panorama.chance) {
    panorama.left = tuning.panorama.frames
    panorama.way = Math.random() < 0.5 ? 1 : -1
    panorama.bearing = -panorama.way * tuning.panorama.step * (tuning.panorama.frames / 2) + (Math.random() - 0.5) * tuning.glanceBearing
  }
  if (panorama.left > 0) {
    panorama.left -= 1
    panorama.bearing += panorama.way * tuning.panorama.step
    mast.glance.set(Math.sin(panorama.bearing) * far, 0, -Math.cos(panorama.bearing) * far)
    mast.glanceAt = time + tuning.panorama.hold
    return
  }
  const back = !driving && Math.random() < tuning.lookBackChance
  const spread = driving ? tuning.glanceBearing * 0.35 : tuning.glanceBearing
  const bearing = (back ? Math.PI : 0) + (Math.random() * 2 - 1) * spread
  const distance = tuning.glanceDistance.min + Math.random() * (far - tuning.glanceDistance.min)
  mast.glance.set(Math.sin(bearing) * distance, 0, -Math.cos(bearing) * distance)
  mast.glanceAt = time + tuning.glanceSeconds.min + Math.random() * (tuning.glanceSeconds.max - tuning.glanceSeconds.min)
}

const earth = planets.find((planet) => planet.name === 'Earth')
const toEarth = new Vector3()

/** The high-gain antenna keeps turned toward Earth as the sky and Percy turn, a step every few seconds, as far as its mount goes. */
function animateAntenna(rig: Rig, antenna: Antenna, dt: number, time: number) {
  const tuning = roverAntennaTuning
  if (earth && time >= antenna.nextAt) {
    antenna.nextAt = time + tuning.everySeconds
    const { direction } = planetAt(earth, useCampaign.getState().live.absSeconds, timeTuning)
    toEarth.set(direction.x, 0, direction.z).applyQuaternion(rootQ.setFromRotationMatrix(rig.root.matrixWorld).invert())
    // Its long side may point either way, so half a turn is as good as none.
    antenna.goal = Math.sin(2 * Math.atan2(toEarth.x, toEarth.z)) * tuning.limit
  }
  const { servo } = antenna
  if (servo.speed === 0 && Math.abs(antenna.goal - servo.at) < 1e-5) return
  stepServo(servo, antenna.goal, tuning.speed, tuning.accel, dt)
  // About the rover's up axis, which is also the antenna's parent's y.
  antenna.node.quaternion.copy(antenna.rest).premultiply(turnQ.setFromAxisAngle(yAxis, servo.at))
  roverLive.mastSpeed += Math.abs(servo.speed)
}

/** Which wheel is dug in when Percy is stuck: the front left, in roverWheels order. */
const stuckWheel = 4

/** The wheels, the suspension and the body's weight on them. */
function animateWheels(rig: Rig, dt: number) {
  const { drive, last, chassis } = rig
  const tuning = roverChassisTuning
  // Turning in place to face Ginny: the corner wheels swing to the diamond first and back after.
  const turning = performance.now() / 1000 - roverLive.turnAt < turnHoldSeconds
  const goal = turning ? 1 : 0
  drive.turnBlend += Math.sign(goal - drive.turnBlend) * Math.min(Math.abs(goal - drive.turnBlend), dt * turnSteerRate)
  const rolled = roverLive.distance + landingLive.rolled
  drive.driven = rolled - last.distance
  drive.turned = roverLive.turnSpin - last.turnSpin
  drive.curvature = roverLive.curvature
  last.distance = rolled
  last.turnSpin = roverLive.turnSpin
  const { craft } = roverLive
  const ginnyAway = Math.hypot(craft.x - rig.root.matrixWorld.elements[12], craft.z - rig.root.matrixWorld.elements[14])

  // Setting off and stopping knock the body back on its suspension. A jump (a load, a sleep) does not.
  if (dt > 0) {
    const jumped = Math.abs(drive.driven) > 0.5 || useCampaign.getState().sleep != null
    const speed = jumped ? 0 : drive.driven / dt
    const change = (speed - rig.speed) * approach(tuning.lean.smooth, dt)
    rig.speed += change
    const aboard = roverLive.ginnyLanded && ginnyAway < 1.5 ? tuning.lean.aboard : 1
    if (!jumped) rig.lean.speed += change * tuning.lean.kick * aboard
  }

  // Stuck: a try at driving out every few seconds, the dug-in wheel slipping round. Held by dusty cameras, no wheel is.
  const { live } = useCampaign.getState()
  const stuck = live.rover.stuck != null && live.rover.stuck !== dustyMastTuning.mission
  rig.dug += ((stuck ? 1 : 0) - rig.dug) * approach(1.2, dt)
  rig.stuckFor = stuck ? rig.stuckFor + dt : 0
  let heave = joyMoves(rig.joy.at).rock
  drive.slip.fill(0)
  if (stuck && ginnyAway < tuning.stuck.seenWithin) {
    const { hour } = clockAt(live.absSeconds, timeTuning)
    if (hour > roverTuning.driveStartHour && hour < roverTuning.driveEndHour) {
      const attempt = stuckTry(rig.stuckFor, tuning.stuck)
      heave = attempt.heave * tuning.stuck.heave
      const metres = attempt.slip * tuning.stuck.slipSpeed * dt
      for (let index = 0; index < drive.slip.length; index += 1) {
        drive.slip[index] = metres * (index === stuckWheel ? 1 : tuning.stuck.othersShare)
      }
      if (attempt.slip > 0.1 && ginnyAway < tuning.dust.seenWithin) throwDust(rig, stuckWheel, tuning.dust.slipping * attempt.slip, attempt.slip, dt, rig.slipCarry)
    }
  }
  stepSpring(rig.lean, heave, tuning.lean.rate, tuning.lean.damping, dt)
  rig.root.rotation.x = rig.lean.at
  drive.lean = rig.lean.at
  for (let index = 0; index < drive.offsets.length; index += 1) {
    drive.offsets[index] = ((landingLive.wheels ?? roverLive.wheelOffsets)[index] ?? 0) - (index === stuckWheel ? rig.dug * tuning.stuck.sink : 0) - landingLive.hang
  }
  if (chassis) poseChassis(chassis, drive, dt)

  // A little dust off the treads as it rolls.
  const pace = Math.abs(rig.speed)
  if (pace > 0.15 && ginnyAway < tuning.dust.seenWithin) {
    const wheel = Math.floor(Math.random() * roverWheels.length)
    throwDust(rig, wheel, tuning.dust.driving * roverWheels.length * Math.min(1.5, pace / 0.75), 0, dt, rig.wheelCarry)
  }
}

const treadAt = new Vector3()
const treadBack = new Vector3()

/** Dust off the back of a wheel: rolling, a low trail left behind; slipping (`force`, 0..1), a spray thrown back. */
function throwDust(rig: Rig, wheel: number, rate: number, force: number, dt: number, carry: { value: number }) {
  const puff = particleTuning.wheelDust
  const { dust } = particleTuning
  for (let i = emitCount(rate, dt, carry); i > 0; i -= 1) {
    const { x, z } = roverWheels[wheel]
    treadAt.set(x + (Math.random() - 0.5) * 0.28, (rig.drive.offsets[wheel] ?? 0) + 0.05, z + 0.2).applyMatrix4(rig.root.matrixWorld)
    treadBack.set((Math.random() - 0.5) * 0.3, 0, 1).transformDirection(rig.root.matrixWorld)
    const speed = (puff.speed + force * puff.slipSpeed) * (0.5 + Math.random())
    const shade = 0.9 + Math.random() * 0.2
    emitParticle({
      x: treadAt.x,
      y: treadAt.y,
      z: treadAt.z,
      vx: treadBack.x * speed,
      vy: puff.lift + force * puff.slipLift * Math.random(),
      vz: treadBack.z * speed,
      life: puff.life * (0.6 + Math.random() * 0.8),
      size: puff.size * (0.7 + Math.random() * 0.6),
      grow: puff.grow,
      r: dust.r * shade,
      g: dust.g * shade,
      b: dust.b * shade,
      alpha: puff.alpha * (1 + force),
      drag: 1.6,
      rise: -0.12 - force * 0.6,
      dusty: true,
      flat: 0.7,
    })
  }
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
  /**
   * Fitting an upgrade: the gripper holds the part at `hold` in Ginny's frame, hanging `back` from it
   * until the part goes on. `onTop`: the work is on top of her panel. `carrying`: the part is still in its fingers. `beat` counts the welder's spots.
   */
  install?: { hold: Vec3; back: number; onTop: boolean; waiting: boolean; holding: boolean; carrying: boolean; welding: boolean; arc: boolean; beat: number }
  /** Collecting a sample: the turret holds off while the gripper goes in. */
  grip?: boolean
  /** Work on Ginny on the pad, which the arm stays bent for. */
  onPad?: boolean
}

const goalTarget = new Vector3()
const goalAim = new Vector3()
const local = new Vector3()

const readyTarget = new Vector3()
const readyAim = new Vector3()

/** Real milliseconds a frame the arm may spend working out its next move. The whole of it takes 10 to 50. */
const planBudget = 5
const planChunk = 12
/** Steps a move's curve is measured in. */
const moveSteps = 64

function animateArm(rig: Rig, arm: Arm, dt: number, time: number) {
  rig.root.updateWorldMatrix(true, false)
  rig.root.getWorldQuaternion(rootQ)
  up.set(0, 1, 0).applyQuaternion(rootQ)
  installFx.glow.visible = false
  // A science stop set aside for Ginny: the arm lifts to its ready pose and waits there.
  const sciencePaused = roverTaskHeld() && roverActivity(useCampaign.getState().live.rover) != null
  const resting = putAway(useCampaign.getState().live)
  const goal =
    installGoal(rig) ?? cleaningGoal(rig, time) ?? handOverGoal(rig) ?? (sciencePaused || resting ? null : scienceGoal(rig, arm))
  // Folding away runs at the pace of the job it finished.
  if (goal) arm.speed = goal.speed

  // Each new job (or the way home from it) is one move, with every joint turning at once,
  // planned clear of Percy, the mast, the pad and Ginny before it starts. At its end the
  // arm follows the job itself, whose spot shifts a little.
  const key = goal ? jobKey(goal) : sciencePaused && arm.out ? 'ready' : 'stow'
  if (key !== arm.route) {
    // Home from a finished job is the way it came.
    const back = key === 'stow' && arm.move?.from === 'stow' && arm.move.to === arm.route && arm.move.at >= arm.move.path.length
    arm.move = back && arm.move ? reversed(arm.move) : null
    arm.route = key
    arm.goalMemo = freshMemo()
    arm.plan = null
  }
  const target = key === 'stow' ? arm.rest : goal ? solveArm(rig, arm, goal, arm.goalMemo) : solveReady(rig, arm)
  // Arrived, and holding the tool on the job.
  let onGoal = false
  let turned = 0
  // A slow science arm still does not take half a minute to unpack.
  const moveSpeed = Math.max(arm.speed, roverArmTuning.foldSpeed)
  if (!arm.move && (arm.out || key !== 'stow')) planMove(rig, arm, target, key)
  if (arm.move && arm.move.at < arm.move.path.length) {
    arm.out = true
    turned = followMove(arm, arm.move, moveSpeed, dt)
  } else if (arm.move) {
    onGoal = goal != null
    turned = moveJoints(arm, target, onGoal ? arm.speed : moveSpeed, dt)
    if (key === 'stow' && turned === 0) arm.out = false
  }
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
  roverLive.armStowed = !arm.out && goal == null
  // On the rock, the tool's rounds run from when it got there.
  const cutting = goal != null && goal.tool !== 'center' && onGoal
  arm.working = goal == null || goal.tool === 'center' ? 0 : arm.working + (cutting ? dt : 0)
  turnBit(arm, cutting ? arm.science.spin : 0, cutting ? arm.science.feed : 0, dt)
  let fromRest = 0
  arm.joints.forEach((joint, index) => {
    fromRest = Math.max(fromRest, arm.current[index].angleTo(arm.rest[index]))
    joint.quaternion.copy(arm.current[index])
  })
  arm.joints[0].updateMatrixWorld(true)
  if (roverLive.armStowed) roverLive.tubeHeld = false
  const fit = goal?.install
  if (fit) fitPart(arm, fit, dt)
  else {
    arm.hold = null
    carried(null)
    animateGripper(arm.gripper, arm.joints[4], sampleBox(rig), handOverGrip(), roverLive.tubeHeld, dt)
    animateWelder(arm.welder, arm.joints[4], null, lineSide, dt)
  }
  // The cable bundle is modelled for the stowed arm only.
  if (arm.cable) arm.cable.visible = fromRest < 0.04
  if (goal && arm.out) emitArmEffects(rig, arm, goal, dt)
  showLeds(arm, goal, time)
}

/** The coring bit runs up to `share` of its speed, or coasts down, and is fed `feed` metres out past the prongs' tips. */
function turnBit(arm: Arm, share: number, feed: number, dt: number) {
  const { bit } = arm
  if (!bit) return
  // Drawn in, it sits back in the drill's mouth.
  const goal = bit.at.z + feed
  bit.node.position.z += (goal - bit.node.position.z) * approach(9, dt)
  bit.speed += (share * roverScienceMotion.bitSpeed - bit.speed) * approach(4, dt)
  if (bit.speed < 0.01) return
  bit.turn = (bit.turn + bit.speed * dt) % (Math.PI * 2)
  bit.node.quaternion.copy(bit.rest).multiply(turnQ.setFromAxisAngle(bitAxis, bit.turn))
}

const bitAxis = new Vector3(0, 0, 1)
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

const elbowIndex = 2
const relQ = new Quaternion()
const stepQ = new Quaternion()
const stepAxis = new Vector3()

/**
 * The first four joints' angles from the stow in a pose, radians. The elbow's is the one
 * within its limits, since it opens one way only; the rest are within half a turn.
 */
function anglesOf(arm: Arm, pose: readonly Quaternion[]): number[] {
  return arm.axes.map((axis, index) => {
    relQ.copy(arm.rest[index]).invert().multiply(pose[index])
    const angle = wrapAngle(2 * Math.atan2(relQ.x * axis.x + relQ.y * axis.y + relQ.z * axis.z, relQ.w))
    return index === elbowIndex && angle < arm.chain.limits[index][0] ? angle + Math.PI * 2 : angle
  })
}

/** Work on the way to `target` for a few milliseconds, and set off once it is found. */
function planMove(rig: Rig, arm: Arm, target: readonly Quaternion[], key: string) {
  arm.plan ??= planArmPath(arm.chain, arm.angles, anglesOf(arm, target), moveObstacles(rig))
  const until = performance.now() + planBudget
  let done = false
  while (!done && performance.now() < until) done = arm.plan.work(planChunk)
  if (!done) return
  const atRest = arm.angles.every((angle) => Math.abs(angle) < 1e-3)
  arm.move = {
    path: arm.plan.best(),
    reached: new Float32Array(moveSteps + 1),
    at: 0,
    from: atRest ? 'stow' : 'out',
    to: key,
    twist: [arm.current[4].clone(), target[4].clone()],
  }
  measureMove(arm.move)
  arm.plan = null
}

/** Fill in how far the busiest joint has turned by each step along the curve. */
function measureMove(move: ArmMove) {
  let last = armPathAt(move.path, 0)
  for (let step = 1; step <= moveSteps; step += 1) {
    const next = armPathAt(move.path, step / moveSteps)
    move.reached[step] = move.reached[step - 1] + Math.max(...next.map((angle, joint) => Math.abs(angle - last[joint])))
    last = next
  }
  move.path = { ...move.path, length: move.reached[moveSteps] }
}

function reversed(move: ArmMove): ArmMove {
  const back: ArmMove = {
    path: { ...move.path, points: [...move.path.points].reverse() },
    reached: new Float32Array(moveSteps + 1),
    at: 0,
    from: move.to,
    to: move.from,
    twist: [move.twist[1], move.twist[0]],
  }
  measureMove(back)
  return back
}

/** Carry on along the move, easing off the mark and into its end. Returns the busiest joint's turn, radians. */
function followMove(arm: Arm, move: ArmMove, speed: number, dt: number): number {
  const { length } = move.path
  const ease = Math.min(1, Math.max(0.12, Math.min(move.at, length - move.at) / roverArmTuning.moveEaseAngle))
  const step = Math.min(length - move.at, speed * ease * dt)
  move.at = length - move.at - step < 1e-4 ? length : move.at + step
  let k = 1
  while (k < moveSteps && move.reached[k] < move.at) k += 1
  const span = move.reached[k] - move.reached[k - 1]
  const t = (k - 1 + (span > 0 ? Math.min(1, (move.at - move.reached[k - 1]) / span) : 1)) / moveSteps
  arm.angles = armPathAt(move.path, t)
  arm.axes.forEach((axis, index) => arm.current[index].copy(arm.rest[index]).multiply(stepQ.setFromAxisAngle(axis, arm.angles[index])))
  arm.current[4].copy(move.twist[0]).slerp(move.twist[1], t)
  return step
}

/**
 * Turn the joints toward `target` together, so they all arrive at once: following a job
 * whose spot shifts a little. Slows near the end. Returns the largest angle turned, radians.
 */
function moveJoints(arm: Arm, target: readonly Quaternion[], speed: number, dt: number): number {
  let longest = 0
  arm.current.forEach((q, index) => { longest = Math.max(longest, q.angleTo(target[index])) })
  if (longest < 1e-4) {
    arm.current.forEach((q, index) => q.copy(target[index]))
    return 0
  }
  const ease = Math.min(1, Math.max(0.2, longest / roverArmTuning.easeAngle))
  const step = Math.min(longest, speed * ease * dt)
  arm.current.forEach((q, index) => turnToward(q, target[index], (step * q.angleTo(target[index])) / longest))
  // The same turn of each joint it was on, so the next move starts from here.
  const now = anglesOf(arm, arm.current)
  arm.angles = arm.angles.map((angle, index) => angle + wrapAngle(now[index] - angle))
  return step
}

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

/** Where the arm waits while a science stop is set aside for Ginny: the turret over the ground in front. */
function solveReady(rig: Rig, arm: Arm): readonly Quaternion[] {
  const spot = roverArmTuning.ready
  readyTarget.set(spot.x, spot.y, spot.z).applyMatrix4(rig.root.matrixWorld)
  readyAim.copy(up).negate()
  return solveArm(rig, arm, { target: readyTarget, aim: readyAim, tool: 'center', twist: 0, speed: 0, grit: 0 }, arm.goalMemo)
}

/** Which job a goal belongs to: a change of job plans a new route. */
function jobKey(goal: Goal): string {
  return goal.install ? 'install' : goal.tool === 'center' ? 'pad' : `science-${goal.tool}`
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
  return { target: goalTarget, aim: goalAim, tool: 'center', twist: 0, speed: roverArmTuning.cleanSpeed, grit: 0, grip: true, onPad: true }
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
  return { target: panel, aim: goalAim, tool: 'center', twist: wobble, speed: roverArmTuning.cleanSpeed, grit: 0, onPad: true }
}

const installHoldAt = new Vector3()
const weldTip = new Vector3()
const craftQ = new Quaternion()
const towardArm = new Vector3()
const fingertips = new Vector3()
const lineAhead = new Vector3()
const lineSide = new Vector3()
const lineUp = new Vector3()
const torchFrom = new Vector3()

/** Fitting an upgrade: hold the turret off Ginny's near side while the gripper puts the part on and the welder joins it. */
function installGoal(rig: Rig): Goal | null {
  const job = installing()
  if (!job || job.software) return null
  const tuning = installTuning
  const { progress } = job
  const area = installAreas[job.part]
  const part = carried(job.id)
  const shoulder = rig.arm!.joints[0].getWorldPosition(local)
  towardArm.copy(shoulder).sub(roverLive.craft).applyQuaternion(craftTurn().invert())
  const hold = installHold(area, part?.seat ?? null, towardArm, progress)
  const seconds = progress * campaignTuning.installSeconds
  const beat = Math.max(0, seconds - tuning.weldFrom * campaignTuning.installSeconds) / tuning.stepSeconds
  const welding = !job.waiting && progress >= tuning.weldFrom && progress < tuning.weldTo
  // The turret stays put for the whole job, off the first hold, reaching in from Percy's side and a little above.
  craftPoint(installHold(area, part?.seat ?? null, towardArm, 0), installHoldAt)
  goalAim.copy(installHoldAt).sub(shoulder)
  goalAim.addScaledVector(up, -goalAim.dot(up))
  goalAim.normalize().multiplyScalar(0.7).addScaledVector(up, -0.7).normalize()
  goalTarget.copy(installHoldAt).addScaledVector(goalAim, -tuning.standoff)
  const handsOver = part?.kept ? tuning.seated : tuning.showFrom
  return {
    target: goalTarget,
    aim: goalAim,
    tool: 'center',
    twist: 0,
    speed: roverArmTuning.installSpeed,
    grit: 0,
    onPad: true,
    install: {
      hold,
      back: tuning.hangBack * (1 - smooth((progress - tuning.showFrom) / (tuning.seated - tuning.showFrom))),
      onTop: area === 'panel',
      waiting: job.waiting,
      holding: progress < tuning.fitFrom,
      carrying: progress <= handsOver,
      welding,
      arc: welding && beat % 1 > tuning.moveShare,
      beat,
    },
  }
}

/** The gripper takes the part to its place and holds it there; the welder comes in from its own side, and leaves first. */
function fitPart(arm: Arm, fit: NonNullable<Goal['install']>, dt: number) {
  const turret = arm.joints[4]
  const { shown } = arm.gripper
  if (arm.hold) arm.hold.lerp(fit.hold as Vector3, 1 - Math.exp(-installTuning.holdGlide * dt))
  else arm.hold = new Vector3().copy(fit.hold as Vector3)
  // No arc while it is on its way from one leg to the next.
  if (arm.hold.distanceTo(fit.hold as Vector3) > installTuning.weldNear) fit.arc = false
  craftPoint(arm.hold, installHoldAt)
  weldFrame(arm.welder, turret, installHoldAt, fit.onTop, lineAhead, lineSide, lineUp)
  if (fit.welding) {
    const spot = weldSpot(fit.beat)
    weldTip.copy(installHoldAt).addScaledVector(lineAhead, spot.ahead).addScaledVector(lineSide, spot.side).addScaledVector(lineUp, spot.up)
    // A tall part is held high, and joined on at the panel.
    if (fit.onTop) weldTip.addScaledVector(lineUp, installTuning.work.panelHeight - fit.hold.y)
  }
  // On top of the panel the torch leans in from above, clear of its edge.
  torchFrom.copy(lineSide)
  if (fit.onTop) torchFrom.addScaledVector(lineUp, installTuning.topLean)
  animateWelder(arm.welder, turret, fit.welding ? weldTip : null, torchFrom, dt)
  // It lets go before it draws back.
  const closed = fit.holding ? 1 : Math.max(0, shown.closed - dt / gripperTuning.gripSeconds)
  let { reach } = shown
  if (!fit.waiting && fit.holding) reach = Math.min(1, reach + dt / gripperTuning.extendSeconds)
  else if (closed <= 0) reach = Math.max(0, reach - dt / gripperTuning.retractSeconds)
  installHoldAt.addScaledVector(lineAhead, -fit.back)
  animateGripper(arm.gripper, turret, installHoldAt, { reach, closed, holding: fit.holding, done: false }, false, dt, true)

  // Ginny's own part takes over from the one in the fingers just where they have it.
  arm.gripper.head.updateWorldMatrix(true, false)
  fingertips.set(0, gripperTuning.fingerLength, 0).applyMatrix4(arm.gripper.head.matrixWorld)
  const turn = craftTurn()
  const { part, copy } = carry
  if (part && copy) {
    copy.visible = fit.carrying
    copy.quaternion.copy(turn)
    copy.scale.setScalar(part.size)
    copy.position.copy(part.middle).multiplyScalar(-part.size).applyQuaternion(turn).add(fingertips)
  }
  Object.assign(roverLive.partHeld, xyz(fingertips.sub(roverLive.craft).applyQuaternion(turn.invert())))
}

function xyz({ x, y, z }: Vector3): Vec3 {
  return { x, y, z }
}

/** Ginny's attitude. Shared: use it before asking again. */
function craftTurn(): Quaternion {
  const { x, y, z, w } = roverLive.craftQuat
  return craftQ.set(x, y, z, w)
}

/** A point in Ginny's frame, from her feet, in the world. */
function craftPoint(point: { x: number; y: number; z: number }, out: Vector3): Vector3 {
  return out.set(point.x, point.y, point.z).applyQuaternion(craftTurn()).add(roverLive.craft)
}

function scienceGoal(rig: Rig, arm: Arm): Goal | null {
  const activity = roverActivity(useCampaign.getState().live.rover)
  if (!activity) return null
  const kind = activity.site.kind
  const spot = roverArmTuning.workSpot
  let offsetX = 0
  let offsetZ = 0
  if (kind === 'proximity') {
    const spots = roverArmTuning.proximitySpots
    const pick = spots[Math.floor(arm.working / roverArmTuning.proximitySeconds) % spots.length]
    offsetX = pick.x
    offsetZ = pick.z
  }
  local.set(spot.x + offsetX, 0, spot.z + offsetZ).applyMatrix4(rig.root.matrixWorld)
  const ground = terrainHeight(local.x, local.z, terrainTuning)
  const motion = scienceMotion(kind, arm.working, arm.science)
  goalTarget.set(local.x, ground + motion.height, local.z)
  goalAim.copy(up).negate()
  return {
    target: goalTarget,
    aim: goalAim,
    tool: kind === 'proximity' ? 'watson' : 'drill',
    twist: 0,
    speed: roverArmTuning.scienceSpeed,
    grit: motion.grit,
  }
}

const toolWorld = new Vector3()
const jetDir = new Vector3()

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
        dusty: true,
      })
    }
    return
  }
  // Between rounds, a puff of gas clears the cuttings off the rock.
  if (reached && goal.tool === 'drill' && arm.science.puff) emitClearing(rig, goal.target, dt)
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
      dusty: true,
    })
  }
}

/** The gas dust remover: cuttings race out over the rock from under the tool. */
function emitClearing(rig: Rig, at: Vector3, dt: number) {
  const puff = particleTuning.clearing
  const { dust } = particleTuning
  for (let i = emitCount(puff.rate, dt, rig.jetCarry); i > 0; i -= 1) {
    const angle = Math.random() * Math.PI * 2
    const speed = puff.speed * (0.4 + Math.random() * 0.8)
    emitParticle({
      x: at.x,
      y: at.y + 0.01,
      z: at.z,
      vx: Math.cos(angle) * speed,
      vy: 0.1 + Math.random() * 0.35,
      vz: Math.sin(angle) * speed,
      life: puff.life * (0.6 + Math.random() * 0.8),
      size: puff.size,
      grow: puff.grow,
      r: dust.r * 1.1,
      g: dust.g * 1.08,
      b: dust.b * 1.05,
      alpha: puff.alpha,
      drag: 2.4,
      rise: -0.1,
      dusty: true,
      flat: 0.7,
    })
  }
}

/** The welder's arc: a flickering glow at its tip and a shower of sparks. */
function emitWeld(rig: Rig, spot: Vector3, dt: number) {
  const { glow } = installFx
  const flicker = 0.5 + Math.random() * 0.5
  glow.visible = true
  glow.position.copy(spot)
  glow.scale.setScalar(0.05 + flicker * 0.045)
  glow.material.opacity = flicker * installTuning.weldLight * 0.5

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
      glows: true,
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
const outward = new Vector3()
const turretQ = new Quaternion()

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

function roverLocalObstacles(): ArmObstacles {
  const radii = roverArmTuning.clearance
  localPack.capsules.length = 0
  localPack.spheres.length = 0
  localPack.cylinders.length = 0
  localPack.boxes.length = 0
  for (const box of roverArmTuning.bodyBoxes) localPack.boxes.push(box)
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
  invRoot.copy(rig.root.matrixWorld).invert()
  hit += armPenetration(
    world.map((capsule) => capsuleInRoot(capsule, invRoot)),
    roverLocalObstacles(),
    true,
    false,
  )
  return hit
}

/** What a move keeps clear of, in the rover's frame: Percy, the mast and its head whichever way it turns, the open pad, Ginny on it, and the ground. */
function moveObstacles(rig: Rig): ArmObstacles {
  const { mast } = rig
  const keep = roverArmTuning.moveClearance
  const local = roverLocalObstacles()
  const capsules: Capsule[] = []
  const cylinders = [...local.cylinders]
  invRoot.copy(rig.root.matrixWorld).invert()
  if (mast) {
    mast.pan.getWorldPosition(mastBase).applyMatrix4(invRoot)
    const { x, y, z } = mastBase
    capsules.push({ a: { x, y: keep.mastFoot, z }, b: { x, y, z }, r: roverArmTuning.clearance.mast })
    cylinders.push({ x, z, y0: y - keep.head.below, y1: y + keep.head.above, r: keep.head.radius })
  }
  localA.set(roverLive.craft.x, roverLive.craft.y, roverLive.craft.z).applyMatrix4(invRoot)
  if (Math.hypot(localA.x, localA.z) < 3) {
    for (const part of keep.craft) cylinders.push({ x: localA.x, z: localA.z, y0: localA.y + part.from, y1: localA.y + part.to, r: part.radius })
  }
  const ground = { min: { x: -4, y: -1, z: -4 }, max: { x: 4, y: 0.03, z: 4 } }
  return { capsules, spheres: [], cylinders, boxes: [...local.boxes, ...roverArmTuning.frontBoxes, ground] }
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

/** Swing the whole arm round at the shoulder, from the stow, to face wristGoal. */
function swingTo(arm: Arm) {
  const [shoulder, , elbow] = arm.joints
  worldOf(shoulder, S)
  a.copy(worldOf(elbow, E)).sub(S)
  b.copy(wristGoal).sub(S)
  rotateWorld(shoulder, up, signedAngle(inPlane(a, up), inPlane(b, up), up))
}

/**
 * For a tool that looks out of the turret's side: turn the turret so the tool faces out
 * along the arm. Bringing the wrist down then points it at the ground with the turret on
 * its side beyond, as on the real rover. Leaves the wrist's goal in wristGoal.
 */
function faceDown(arm: Arm, goal: Goal, face: Vector3, toolPoint: (out: Vector3) => Vector3) {
  const [shoulder, , , wrist, turret] = arm.joints
  wristGoal.copy(goal.target)
  // Turning the turret moves the wrist's goal, and that turns the shoulder: a few rounds settle it.
  for (let round = 0; round < 4; round += 1) {
    swingTo(arm)
    outward.copy(wristGoal).sub(worldOf(shoulder, S))
    const away = inPlane(outward, up).length()
    outward.normalize()
    // The wrist runs a little to one side of the shoulder: swing on until it is the wrist that lines up.
    normal.crossVectors(up, outward)
    const aside = worldOf(wrist, W).sub(S).dot(normal)
    const more = -Math.asin(Math.max(-0.9, Math.min(0.9, aside / Math.max(away, 0.1))))
    rotateWorld(shoulder, up, more)
    outward.applyAxisAngle(up, more)
    a.copy(face).transformDirection(turret.matrixWorld)
    rotateWorld(turret, up, signedAngle(inPlane(a, up), outward, up))
    normal.crossVectors(up, outward).normalize()
    toolPoint(P).sub(worldOf(wrist, W)).applyAxisAngle(normal, signedAngle(outward, goal.aim, normal))
    wristGoal.copy(goal.target).sub(P)
  }
  turretQ.copy(turret.quaternion)
}

/** One IK solve onto `goal`, leaving the joints posed; returns how far the pose clips. */
function solvePose(rig: Rig, arm: Arm, goal: Goal, memo?: SolveMemo): number {
  const [shoulder, upper, elbow, wrist, turret] = arm.joints
  setChain(arm, arm.rest)
  const toolLocal = arm.tools[goal.tool]
  const toolPoint = (out: Vector3) => out.copy(toolLocal).applyMatrix4(turret.matrixWorld)
  const face = arm.faces[goal.tool]
  turretQ.copy(turret.quaternion)
  if (face) faceDown(arm, goal, face, toolPoint)
  else {
    const toolReach = toolPoint(P).distanceTo(worldOf(wrist, W))
    wristGoal.copy(goal.target).addScaledVector(goal.aim, -toolReach)
    swingTo(arm)
  }
  azimuthQ.copy(shoulder.quaternion)

  worldOf(upper, U)
  // The links and the reach as seen square on to the arm's plane, which every joint past the shoulder keeps to.
  const flat = (from: Vector3, to: Vector3) => {
    b.copy(to).sub(from)
    return face ? inPlane(b, normal).length() : b.length()
  }
  const L1 = flat(U, worldOf(elbow, E))
  const L2 = flat(E, worldOf(wrist, W))
  let D = flat(U, wristGoal)
  const maxD = (L1 + L2) * (goal.onPad ? roverArmTuning.padReach : roverArmTuning.reach)
  const minD = Math.abs(L1 - L2) + 0.05
  if (D > maxD) {
    // Out of reach: stretch toward it and point the tool at it from there.
    wristGoal.sub(U).multiplyScalar(maxD / D).add(U)
    D = maxD
    reachAim.copy(goal.target).sub(wristGoal).normalize()
    if (!face) goal = { ...goal, aim: reachAim }
  } else if (D < minD) {
    wristGoal.sub(U).multiplyScalar(minD / Math.max(D, 1e-4)).add(U)
    D = minD
  }

  if (face) horizontal.copy(outward)
  else inPlane(horizontal.copy(wristGoal).sub(S), up)
  if (horizontal.lengthSq() < 1e-6) horizontal.set(0, 0, -1).applyQuaternion(rootQ)
  horizontal.normalize()
  normal.crossVectors(up, horizontal).normalize()

  // Elbow: try both bends (and both ways round from the folded rest) and keep the one that lands highest.
  const wanted = Math.acos(Math.min(1, Math.max(-1, (L1 * L1 + L2 * L2 - D * D) / (2 * L1 * L2))))
  a.copy(U).sub(worldOf(elbow, E))
  b.copy(worldOf(wrist, W)).sub(E)
  if (face) {
    inPlane(a, normal)
    inPlane(b, normal)
  }
  const restBend = a.angleTo(b)
  // Point the tool along the aim: an instrument by the way it faces, the middle by the line on from the wrist.
  const alignWrist = () => {
    if (face) a.copy(face).transformDirection(turret.matrixWorld)
    else a.copy(toolPoint(P)).sub(worldOf(wrist, W))
    b.copy(goal.aim)
    rotateWorld(wrist, normal, signedAngle(inPlane(a, normal), inPlane(b, normal), normal))
    if (face || goal.twist === 0) return
    a.copy(toolPoint(P)).sub(worldOf(wrist, W)).normalize()
    rotateWorld(turret, a, goal.twist)
  }
  let best: { angle: number; error: number; height: number; hit: number; pick: number } | null = null
  let kept: { angle: number; error: number; hit: number } | null = null
  const angles = [wanted - restBend, restBend - wanted, wanted + restBend, -(wanted + restBend)]
  for (let pick = 0; pick < angles.length; pick += 1) {
    const angle = angles[pick]
    resetAfterAzimuth(arm)
    rotateWorld(elbow, normal, angle)
    alignUpper(upper, wrist)
    alignWrist()
    const error = worldOf(wrist, W).distanceTo(wristGoal)
    const height = worldOf(elbow, E).dot(up)
    // At Ginny, a bend that lands off the wrist's spot counts as clipping by as much, or it
    // could win by leaning back over the deck. The wrist's own offset to the side is no miss.
    const missed = goal.onPad ? Math.max(0, inPlane(b.copy(W).sub(wristGoal), normal).length() - 0.04) : 0
    const hit = posePenetration(rig, arm) + missed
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

  alignWrist()

  return posePenetration(rig, arm)

  function resetAfterAzimuth(armToReset: Arm) {
    armToReset.joints.forEach((joint, index) => joint.quaternion.copy(index === 0 ? azimuthQ : index === 4 ? turretQ : armToReset.rest[index]))
    armToReset.joints[0].updateMatrixWorld(true)
  }

  function alignUpper(upperJoint: Object3D, wristJoint: Object3D) {
    a.copy(worldOf(wristJoint, W)).sub(U)
    b.copy(wristGoal).sub(U)
    rotateWorld(upperJoint, normal, signedAngle(inPlane(a, normal), inPlane(b, normal), normal))
  }
}
