import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, type RefObject } from 'react'
import { BoxGeometry, Group, MathUtils, Mesh, MeshStandardMaterial, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { play, setEngines } from '../audio/engine.ts'
import { percyShadowTuning, shadowLayers } from '../config/graphics.ts'
import { deployTuning, landingLook, landingTuning, landingVideo } from '../config/landing.ts'
import { particleTuning } from '../config/particles.ts'
import { cameraTuning, terrainTuning } from '../config/tuning.ts'
import { deployPose, groundBlast, landingPose, landingShot, type DeployPose } from '../game/landing.ts'
import { smooth } from '../game/motion.ts'
import { roverPose, roverSuspensionPose } from '../game/rover.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'
import { reportLoading, useLoading } from '../state/loading.ts'
import { markCraftShadows } from './craftShadows.ts'
import { finishLanding, landingLive, useLanding } from './landing.ts'
import { emitCount, emitParticle } from './particlePool.ts'
import { liftFrom, roverBumps } from './roverGround.ts'
import { createSkycrane, loadSkycrane, useSkycraneModel } from './skycrane.ts'

if (useLanding.getState().phase === 'waiting') loadSkycrane()
else reportLoading('skycrane')

/** The moment shown behind the loading screen: everything the scene draws is in view, so it is all compiled before it starts. */
const warmAt = landingTuning.touchdown - 2.5

const up = new Vector3(0, 1, 0)
const right = new Vector3(1, 0, 0)
const forward = new Vector3(0, 0, -1)
const site = new Vector3()
const stageAt = new Vector3()
const percyAt = new Vector3()
const heading = new Vector3()
const eye = new Vector3()
const eyeTo = new Vector3()
const look = new Vector3()
const frame = new Quaternion()
const turned = new Quaternion()
const tip = new Quaternion()
const ground = new Quaternion()
const carry = { value: 0 }
const back = new Vector3(0, 0, 1)
const carriedAt = new Vector3()
const carried = new Quaternion()
const unspawn = new Quaternion()
const gameEye = new Vector3()
const gameLook = new Vector3()
const hinge = new Vector3(deployTuning.hinge.x, deployTuning.hinge.y, deployTuning.back)
/** Ginny faces Percy: the other way round. */
const facing = new Quaternion().setFromAxisAngle(up, Math.PI)
const groundAt = (x: number, z: number) => terrainHeight(x, z, terrainTuning)

type LandingProps = {
  /** Percy inside its placed group: moved off its parked spot while it is in the air. */
  percy: RefObject<Group | null>
  /** Ginny inside hers: under Percy until she is set down. */
  ginny: RefObject<Group | null>
}

/**
 * The opening scene: the skycrane lowers Percy, cuts it loose and flies off; Percy sets Ginny down
 * and backs away, and the camera comes round to the view the game starts with (src/game/landing.ts).
 * It runs over the parked start of a new game, whose clock waits for it.
 */
export function Landing({ percy, ginny }: LandingProps) {
  const { stage, paints } = useSkycraneModel()
  const crane = useMemo(() => createSkycrane(stage, paints), [stage, paints])

  const arm = useMemo(() => createArm(), [])

  useEffect(() => reportLoading('skycrane'), [])
  useEffect(() => () => arm.dispose(), [arm])
  useEffect(() => () => crane.dispose(), [crane])
  useEffect(() => {
    const bodies = [percy.current, ginny.current]
    return () => {
      for (const body of bodies) {
        body?.position.set(0, 0, 0)
        body?.quaternion.identity()
      }
      Object.assign(landingLive, { hang: 0, mast: 1, shadow: null, bars: 0, wheels: null, driving: false, servo: 0, watching: false, fold: 0, blades: 0 })
      setEngines(0, 0)
    }
  }, [percy, ginny])

  useFrame(({ camera }, frameDt) => {
    const body = percy.current
    const parked = body?.parent
    const craft = ginny.current
    const spawn = craft?.parent
    if (!body || !parked || !craft || !spawn || !(camera instanceof PerspectiveCamera)) return
    const loaded = useLoading.getState().open
    // With the video playing over the loading, the clock already stands at the cut.
    const placed = loaded || landingLive.time > 0
    const { phase } = useLanding.getState()
    const dt = phase === 'playing' || phase === 'leaving' ? Math.min(Math.max(frameDt, 0), 0.1) : 0
    const last = landingLive.time
    if (loaded) landingLive.time += dt
    const seconds = placed ? landingLive.time : warmAt
    const pose = landingPose(seconds)
    const deploy = deployPose(seconds)

    // Percy, off its parked spot. In the air it hangs level; near the ground it takes the slope it will stand on.
    // It stands ahead of that spot, over Ginny's, until it backs away. The rocks are looked up from the parked spot, as FlightWorld does.
    const at = roverPose(useCampaign.getState().live.rover)
    const { bumps } = roverBumps(at.x, at.z, performance.now() / 1000)
    const stand = roverSuspensionPose(
      { x: at.x - Math.sin(at.yaw) * deploy.ahead, z: at.z - Math.cos(at.yaw) * deploy.ahead, yaw: at.yaw },
      groundAt,
      liftFrom(bumps),
    )
    site.copy(stand.position)
    ground.copy(stand.orientation)
    frame.setFromAxisAngle(up, at.yaw)
    turned.copy(frame).multiply(tip.setFromAxisAngle(up, pose.turn))
    const lift = pose.percy + pose.hang * landingTuning.hang
    percyAt.set(Math.sin(pose.swing) * (pose.bridle + landingTuning.deck), 0, 0).applyQuaternion(turned).add(site)
    percyAt.y += lift
    tip.setFromAxisAngle(forward, -pose.swing)
    const hanging = turned.clone().multiply(tip)
    ground.slerp(hanging, smooth(pose.percy / 3))
    const unpark = parked.quaternion.clone().invert()
    body.position.copy(percyAt).sub(parked.position).applyQuaternion(unpark)
    body.quaternion.copy(unpark).multiply(ground)
    landingLive.hang = pose.hang * landingTuning.hang
    const { rolled } = landingLive
    landingLive.rolled = deploy.ahead - deployTuning.ahead
    landingLive.driving = loaded && Math.abs(landingLive.rolled - rolled) > 0.1 * dt && dt > 0
    landingLive.wheels = stand.wheelOffsets
    landingLive.watching = deploy.ahead < deployTuning.watchWithin

    // Ginny turns with the arm under the belly, is let go, and drops to where the game has her.
    const swung = tip.setFromAxisAngle(back, (1 - deploy.arm) * (Math.PI / 2))
    arm.group.position.copy(hinge).applyQuaternion(ground).add(percyAt)
    arm.group.quaternion.copy(ground).multiply(swung)
    if (!deploy.held) swung.identity()
    carriedAt.set(-deployTuning.hinge.x, deployTuning.gap - deployTuning.hinge.y, 0).applyQuaternion(swung).add(hinge)
    carriedAt.applyQuaternion(ground).add(percyAt)
    carried.copy(ground).multiply(swung).multiply(facing)
    // Once she is down Percy leaves without her.
    carriedAt.lerp(spawn.position, deploy.fallen)
    carried.slerp(spawn.quaternion, deploy.fallen)
    unspawn.copy(spawn.quaternion).invert()
    craft.position.copy(carriedAt).sub(spawn.position).applyQuaternion(unspawn)
    craft.quaternion.copy(unspawn).multiply(carried)
    landingLive.bars = 1 - deploy.toGame
    landingLive.fold = deploy.fold
    landingLive.blades = deploy.blades
    const before = seconds - Math.max(dt, 1e-3)
    const turnedBy = Math.abs(pose.mast - landingPose(before).mast) + Math.abs(deploy.arm - deployPose(before).arm)
    landingLive.servo = dt > 0 ? (turnedBy * (Math.PI / 2)) / dt : 0
    landingLive.mast = pose.mast

    // The stage leans into its flight, and never sits quite still.
    stageAt.set(pose.stage.x, pose.stage.y, pose.stage.z).applyQuaternion(frame).add(site)
    heading.set(Math.sin(landingTuning.leaves), 0, -Math.cos(landingTuning.leaves)).applyQuaternion(frame)
    crane.group.position.copy(stageAt)
    crane.group.quaternion
      .setFromAxisAngle(eye.crossVectors(up, heading), pose.lean)
      .multiply(turned)
      .multiply(tip.setFromAxisAngle(right, 0.012 * Math.sin(seconds * 1.9)))
      .multiply(tip.setFromAxisAngle(forward, 0.012 * Math.sin(seconds * 1.4 + 1)))
    crane.update(pose, body, seconds, dt)
    // Out of sight behind the camera from then on.
    const gone = seconds >= landingTuning.deploy
    crane.show(!gone)

    if (gone) aimDeploy(camera, seconds, deploy, spawn.position)
    else aim(camera, seconds, pose.hover + pose.assist)

    const between = pose.attached ? 0.5 : 0
    if (gone) landingLive.shadow = { x: percyAt.x, y: percyAt.y + percyShadowTuning.middle, z: percyAt.z, halfSize: percyShadowTuning.halfSize, height: percyShadowTuning.middle }
    else landingLive.shadow = {
      x: MathUtils.lerp(percyAt.x, stageAt.x, between),
      y: pose.attached ? (percyAt.y + stageAt.y + 1) / 2 : percyAt.y + 1,
      z: MathUtils.lerp(percyAt.z, stageAt.z, between),
      halfSize: landingLook.shadowHalfSize,
      height: pose.percy + (pose.attached ? (pose.stage.y - pose.percy + 1) / 2 : 1),
    }

    if (!loaded) {
      // One puff nobody sees, so the dust is ready too.
      emitParticle({ x: percyAt.x, y: site.y + 1, z: percyAt.z, vx: 0, vy: 0, vz: 0, life: 0.2, size: 1, grow: 0, ...particleTuning.dust, alpha: 0.002, drag: 1, rise: 0, dusty: true })
      return
    }
    const thrust = (pose.hover + pose.assist) / 2
    if (!gone) blowDust(groundBlast(stageAt.y - terrainHeight(stageAt.x, stageAt.z, terrainTuning), landingLook.dust.height, 0.35 + thrust), dt)
    const distance = camera.position.distanceTo(stageAt)
    setEngines(phase === 'playing' && !gone ? thrust : 0, distance)
    const passed = (at: number) => last < at && landingLive.time >= at
    if (passed(landingTuning.touchdown)) play('touchdown')
    if (passed(landingTuning.cut)) play('bridleCut')
    if (passed(deployTuning.legsTo - 0.15)) play('roverTick', 1)
    if (passed(deployTuning.drop)) play('roverTick', 1)
    const down = deploy.fallen === 1 && deployPose(last).fallen < 1
    // For one frame: Drone.tsx passes it on in the next.
    landingLive.knock = down ? deployTuning.knock : 0
    if (down) {
      play('landing', 0.3)
      puffUnder(spawn.position)
    }
    if (seconds >= landingTuning.end) finishLanding()
  }, 0.3) // After FlightWorld has placed Percy and the camera, before FirstFrames looks round and Rocks picks what is in view.

  return (
    <>
      <primitive object={crane.group} />
      <primitive object={crane.lines} />
      <primitive object={arm.group} />
    </>
  )
}

/** The arm that turns Ginny upright: down from its hinge on the belly, then in to her side. */
function createArm() {
  const { down, across, thick, colour } = deployTuning.arm
  const material = new MeshStandardMaterial({ color: colour, metalness: 0.6, roughness: 0.45 })
  const group = new Group()
  const bar = (w: number, h: number, d: number, x: number, y: number) => {
    const mesh = new Mesh(new BoxGeometry(w, h, d), material)
    mesh.position.set(x, y, 0)
    group.add(mesh)
  }
  bar(thick, down, thick * 1.6, 0, -down / 2)
  bar(across, thick, thick * 1.6, -across / 2, -down)
  bar(thick * 2.2, thick * 2.2, thick * 5, 0, 0)
  markCraftShadows(group, shadowLayers.percy)
  return {
    group,
    dispose() {
      for (const mesh of group.children) (mesh as Mesh).geometry.dispose()
      material.dispose()
    },
  }
}

/** The field of view that gives the 16 by 9 middle of a taller screen the height `fov` has, degrees. */
function fitted(fov: number, aspect: number): number {
  const { width, height } = landingVideo
  const taller = Math.max(1, width / height / aspect)
  return 2 * MathUtils.radToDeg(Math.atan(Math.tan(MathUtils.degToRad(fov / 2)) * taller))
}

/** On Ginny under Percy, then back and up to where FlightWorld has just put the camera, so the game starts with no cut. */
function aimDeploy(camera: PerspectiveCamera, seconds: number, { toGame }: DeployPose, ginnyAt: Vector3) {
  const { shot } = deployTuning
  gameEye.copy(camera.position)
  gameLook.copy(ginnyAt)
  gameLook.y += cameraTuning.lookHeight
  const share = MathUtils.clamp((seconds - landingTuning.deploy) / (deployTuning.cameraTo - landingTuning.deploy), 0, 1)
  eye.set(...shot.from).lerp(eyeTo.set(...shot.to), share).applyQuaternion(frame).add(ginnyAt)
  look.set(...shot.look).applyQuaternion(frame).add(ginnyAt)
  camera.position.copy(eye.lerp(gameEye, toGame))
  camera.up.copy(up)
  camera.lookAt(look.lerp(gameLook, toGame))
  camera.fov = MathUtils.lerp(fitted(shot.fov, camera.aspect), camera.fov, toGame)
  camera.updateProjectionMatrix()
}

/** A little dust as Ginny's feet come down. */
function puffUnder(at: Vector3) {
  const o = deployTuning.puffs
  const { r, g, b } = particleTuning.dust
  for (let i = 0; i < o.count; i += 1) {
    const angle = Math.random() * Math.PI * 2
    const speed = o.speed * (0.5 + Math.random())
    const out = 0.2 + Math.random() * 0.25
    const x = at.x + Math.cos(angle) * out
    const z = at.z + Math.sin(angle) * out
    const y = groundAt(x, z) + o.size * 0.3
    emitParticle({ x, y, z, vx: Math.cos(angle) * speed, vy: 0.12 * Math.random(), vz: Math.sin(angle) * speed, life: o.life * (0.6 + Math.random() * 0.8), size: o.size * (0.6 + Math.random() * 0.8), grow: o.grow, r, g, b, alpha: o.alpha, drag: 2.2, rise: 0.02, dusty: true, flat: 0.7 })
  }
}

function aim(camera: PerspectiveCamera, seconds: number, thrust: number) {
  const { shot, share } = landingShot(seconds)
  const { on } = shot
  const fov = fitted(shot.fov, camera.aspect)
  eye.set(...shot.from).lerp(eyeTo.set(...shot.to), share).applyQuaternion(on === 'stage' ? turned : frame)
  eye.add(on === 'stage' ? stageAt : site)
  if (on === 'ground') eye.y = Math.max(eye.y, terrainHeight(eye.x, eye.z, terrainTuning) + landingLook.groundClearance)
  const shake = (landingLook.shake * thrust) / Math.max(1, eye.distanceTo(stageAt) / 6)
  eye.x += shake * Math.sin(seconds * 43)
  eye.y += shake * Math.sin(seconds * 51 + 1)
  look.copy(percyAt).lerp(stageAt, MathUtils.lerp(shot.look[0], shot.look[1], smooth(share * shot.pan)))
  look.y += 0.9
  camera.position.copy(eye)
  // Looking straight down there is no up to go by: Percy's nose is at the top.
  if (on === 'stage') camera.up.copy(forward).applyQuaternion(turned)
  else camera.up.copy(up)
  camera.lookAt(look)
  camera.up.copy(up)
  if (camera.fov !== fov) {
    camera.fov = fov
    camera.updateProjectionMatrix()
  }
}

/** The exhaust spreads over the ground and takes the dust with it. */
function blowDust(strength: number, dt: number) {
  const o = landingLook.dust
  if (strength <= 0) return
  const { r, g, b } = particleTuning.dust
  for (let i = emitCount(o.rate * strength, dt, carry); i > 0; i -= 1) {
    const angle = Math.random() * Math.PI * 2
    const out = o.ring + Math.random() * o.ringSpread
    const speed = (o.speed + (Math.random() - 0.5) * o.speedSpread) * (0.4 + 0.6 * strength)
    const x = stageAt.x + Math.cos(angle) * out
    const z = stageAt.z + Math.sin(angle) * out
    emitParticle({
      x,
      y: terrainHeight(x, z, terrainTuning) + o.size * 0.2,
      z,
      vx: Math.cos(angle) * speed,
      vy: o.lift * Math.random(),
      vz: Math.sin(angle) * speed,
      life: o.life + Math.random() * o.lifeSpread,
      size: o.size * (0.7 + Math.random() * 0.6),
      grow: o.grow,
      r,
      g,
      b,
      alpha: o.alpha * (0.35 + 0.65 * strength),
      drag: o.drag,
      rise: o.rise,
      dusty: true,
      flat: o.flat,
    })
  }
}
