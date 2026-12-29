import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, type RefObject } from 'react'
import { type Group, MathUtils, PerspectiveCamera, Quaternion, Vector3 } from 'three'
import { play, setEngines } from '../audio/engine.ts'
import { landingLook, landingTuning } from '../config/landing.ts'
import { particleTuning } from '../config/particles.ts'
import { terrainTuning } from '../config/tuning.ts'
import { groundBlast, landingPose, landingShot } from '../game/landing.ts'
import { smooth } from '../game/motion.ts'
import { roverPose } from '../game/rover.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'
import { reportLoading, useLoading } from '../state/loading.ts'
import { landingLive, leaveLanding, useLanding } from './landing.ts'
import { emitCount, emitParticle } from './particlePool.ts'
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
const trail = new Vector3()
const eye = new Vector3()
const eyeTo = new Vector3()
const look = new Vector3()
const frame = new Quaternion()
const turned = new Quaternion()
const tip = new Quaternion()
const ground = new Quaternion()
const carry = { value: 0 }

type LandingProps = {
  /** Percy inside its placed group: moved off its parked spot while it is in the air. */
  percy: RefObject<Group | null>
}

/**
 * The opening scene: the skycrane lowers Percy, cuts it loose and flies off (src/game/landing.ts).
 * It runs over the parked start of a new game, whose clock waits for it.
 */
export function Landing({ percy }: LandingProps) {
  const { stage, paints } = useSkycraneModel()
  const crane = useMemo(() => createSkycrane(stage, paints), [stage, paints])

  useEffect(() => reportLoading('skycrane'), [])
  useEffect(() => () => crane.dispose(), [crane])
  useEffect(() => {
    const body = percy.current
    return () => {
      body?.position.set(0, 0, 0)
      body?.quaternion.identity()
      Object.assign(landingLive, { hang: 0, mast: 1, shadow: null })
      setEngines(0, 0)
    }
  }, [percy])

  useFrame(({ camera }, frameDt) => {
    const body = percy.current
    const parked = body?.parent
    if (!body || !parked || !(camera instanceof PerspectiveCamera)) return
    const loaded = useLoading.getState().open
    const { phase } = useLanding.getState()
    const dt = phase === 'playing' || phase === 'leaving' ? Math.min(Math.max(frameDt, 0), 0.1) : 0
    const last = landingLive.time
    if (loaded) landingLive.time += dt
    const seconds = loaded ? landingLive.time : warmAt
    const pose = landingPose(seconds)

    // Percy, off its parked spot. In the air it hangs level; near the ground it takes the slope it will stand on.
    site.copy(parked.position)
    ground.copy(parked.quaternion)
    frame.setFromAxisAngle(up, roverPose(useCampaign.getState().live.rover).yaw)
    turned.copy(frame).multiply(tip.setFromAxisAngle(up, pose.turn))
    const lift = pose.percy + pose.hang * landingTuning.hang
    percyAt.set(Math.sin(pose.swing) * (pose.bridle + landingTuning.deck), 0, 0).applyQuaternion(turned).add(site)
    percyAt.y += lift
    tip.setFromAxisAngle(forward, -pose.swing)
    const hanging = turned.clone().multiply(tip)
    ground.slerp(hanging, smooth(pose.percy / 3))
    const unpark = parked.quaternion.clone().invert()
    body.position.copy(percyAt).sub(site).applyQuaternion(unpark)
    body.quaternion.copy(unpark).multiply(ground)
    landingLive.hang = pose.hang * landingTuning.hang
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
    trail.set(0, -Math.cos(pose.lean * 1.15), 0).addScaledVector(heading, -Math.sin(pose.lean * 1.15))
    crane.update(pose, body, trail, seconds)

    aim(camera, seconds, pose.hover + pose.assist)

    const between = pose.attached ? 0.5 : 0
    landingLive.shadow = {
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
    blowDust(groundBlast(stageAt.y - terrainHeight(stageAt.x, stageAt.z, terrainTuning), landingLook.dust.height, 0.35 + thrust), dt)
    const distance = camera.position.distanceTo(stageAt)
    setEngines(phase === 'playing' ? thrust : 0, distance)
    const passed = (at: number) => last < at && landingLive.time >= at
    if (passed(landingTuning.touchdown)) play('touchdown')
    if (passed(landingTuning.cut)) play('bridleCut')
    if (seconds >= landingTuning.end) leaveLanding()
  }, 0.3) // After FlightWorld has placed Percy and the camera, before FirstFrames looks round and Rocks picks what is in view.

  return (
    <>
      <primitive object={crane.group} />
      <primitive object={crane.lines} />
    </>
  )
}

function aim(camera: PerspectiveCamera, seconds: number, thrust: number) {
  const { shot, share } = landingShot(seconds)
  const { fov, on } = shot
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
