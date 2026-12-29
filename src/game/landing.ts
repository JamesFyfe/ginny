import { deployTuning, landingShots, landingTuning, type LandingShot } from '../config/landing.ts'
import { clamp } from './vec.ts'
import { smooth } from './motion.ts'
import type { Vec3 } from './vec.ts'

/**
 * The opening landing as a function of its own clock, seconds: where the skycrane and Percy
 * are, how hard the engines work, and where the camera stands. Nothing here touches the
 * campaign: the game's time starts after it. Heights are over the ground where Percy lands.
 */
export type LandingPose = {
  /** The stage's origin, where the bridles leave it, in the parked rover's frame. */
  stage: Vec3
  /** Its lean toward where it is flying, radians. */
  lean: number
  /** Turn of the stage and Percy from Percy's parked heading. */
  turn: number
  /** Percy's wheels off the ground, m. */
  percy: number
  /** Its swing on the bridles, radians. */
  swing: number
  /** Bridle paid out from the stage to Percy's deck, m. */
  bridle: number
  /** The bridles still hold Percy. */
  attached: boolean
  /** Thrust of the four engines that hover, and of the other four, 0..1. */
  hover: number
  assist: number
  /** The wheels hang free: 1 in the air, settling to 0 as they take the weight. */
  hang: number
  /** Percy's mast, 0 folded on the deck .. 1 up. */
  mast: number
}

const t = landingTuning

/** Metres still to come down before touchdown. */
function above(time: number): number {
  const early = Math.max(0, t.steadyFrom - time)
  return t.sink * Math.max(0, t.touchdown - time) + t.braking * early * early
}

/** The weight coming onto the wheels: a spring that dips past level once or twice. */
function settling(seconds: number): number {
  if (seconds <= 0) return 1
  return Math.exp(-t.settle.damping * seconds) * Math.cos(t.settle.rate * seconds)
}

export function landingPose(time: number): LandingPose {
  const { short, long } = t.bridle
  const bridle = short + (long - short) * smooth((time - t.lowerFrom) / (t.lowerTo - t.lowerFrom))
  const since = Math.max(0, time - t.cut)
  const away = Math.max(0, since - t.flight.after)
  const flown = t.flight.rate * away ** t.flight.power
  const stageY = t.deck + long + above(time) + t.climb.rate * since ** t.climb.power
  const airborne = time < t.touchdown
  // The last of the swing and the turn is gone before the wheels touch.
  const calm = 1 - smooth(time / (t.touchdown - 1))
  return {
    stage: { x: Math.sin(t.leaves) * flown, y: stageY, z: -Math.cos(t.leaves) * flown },
    lean: t.lean.angle * smooth(away / t.lean.seconds),
    turn: t.turn * calm,
    percy: airborne ? stageY - bridle - t.deck : 0,
    swing: t.swing.angle * calm * smooth((time - t.lowerFrom) / 2) * Math.sin((2 * Math.PI * time) / t.swing.seconds),
    bridle,
    attached: time < t.cut,
    hover: time < t.touchdown ? 0.75 : since > 0 ? 1 : 0.55,
    // All eight brake the fall and fly it away.
    assist: since > 0 ? smooth(since / 0.4) : 1 - smooth((time - t.lowerFrom + 1) / 1),
    hang: settling(time - t.touchdown),
    mast: smooth((time - t.mastFrom) / (t.mastTo - t.mastFrom)),
  }
}

export type DeployPose = {
  /** How far the arm has swung down: 0 with Ginny on her side under the belly, 1 upright. */
  arm: number
  /** The arm has her. */
  held: boolean
  /** The arm's fingers, 0 closed .. 1 open, and its wrist, 0 out to her side .. 1 folded in. */
  fingers: number
  wrist: number
  /** Share of the drop to the ground, 0..1. */
  fallen: number
  /** Her legs folded up, 1, to standing, 0. */
  fold: number
  /** Her blades lie along Percy, 1, or as they rest, 0. */
  blades: number
  /** Percy's distance ahead of its parked spot, m. */
  ahead: number
  /** The camera's way from its shot, 0, to the game's own place, 1. */
  toGame: number
}

const d = deployTuning
const during = (time: number, from: number, to: number) => smooth((time - from) / (to - from))

/** Ginny's way out from under Percy, on the same clock. Ends exactly as the game begins. */
export function deployPose(time: number): DeployPose {
  const falling = Math.max(0, time - d.drop)
  return {
    arm: during(time, d.swingFrom, d.swingTo) - during(time, d.armFrom, d.armTo),
    held: time < d.drop,
    // They close again as the wrist folds.
    fingers: during(time, d.drop, d.drop + d.fingersOpen) - during(time, d.wristFrom, d.wristTo),
    wrist: during(time, d.wristFrom, d.wristTo),
    fallen: clamp((0.5 * d.gravity * falling * falling) / d.gap, 0, 1),
    fold: 1 - during(time, d.legsFrom, d.legsTo),
    blades: 1 - during(time, d.bladesFrom, d.bladesTo),
    ahead: d.ahead * (1 - during(time, d.driveFrom, d.driveTo)),
    toGame: during(time, d.cameraFrom, d.cameraTo),
  }
}

/** The shot on screen, and how far through it is, 0..1. The last runs until Ginny's (deployTuning.shot). */
export function landingShot(time: number, shots: readonly LandingShot[] = landingShots): { shot: LandingShot; share: number } {
  const index = Math.max(0, shots.findIndex((shot) => time < shot.until))
  const from = index > 0 ? shots[index - 1].until : 0
  const until = Math.min(shots[index].until, t.deploy)
  return { shot: shots[index], share: Math.min(1, Math.max(0, (time - from) / (until - from))) }
}

/** How strongly the exhaust works the ground under a stage `height` metres up, 0..1. */
export function groundBlast(height: number, reach: number, thrust: number): number {
  return Math.max(0, 1 - Math.max(0, height) / reach) ** 1.5 * thrust
}
