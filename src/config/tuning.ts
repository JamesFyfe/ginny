import type { FlightConfig } from '../game/flight.ts'
import type { RockKeepOut } from '../game/rocks.ts'
import type { TerrainConfig } from '../game/terrain.ts'
import { mapLayout } from './map.ts'
import { playArea } from './playArea.ts'

/** Renderer switch. Sky colours live in sky.ts; the ground colour is on the terrain mesh. */
export const sceneTuning = {
  forceWebGL: false,
} as const

/** Mars flight constants from docs/plan.md. */
export const physics = {
  /** Surface gravity, m/s². */
  gravity: 3.72,
  /** Air density relative to Earth. Drag stays small, so braking is mostly tilt. */
  airDensityRatio: 0.01,
} as const

const earthSeaLevelDensity = 1.225

/**
 * Thrust over weight holding power up in ordinary flight. Above 1 so hover and liftoff
 * stay easy, but low enough that climbs are deliberate and the craft feels its weight.
 */
const climbThrust = 1.25
/** Thrust held in reserve on top of that, only for catching a fall with power up (climbRotorMax). */
const catchReserve = 1.1
/** Thrust over weight with the rotor at 100%. */
const thrustToWeight = climbThrust * catchReserve

/**
 * Tilt at which climb thrust only just holds altitude out of ground effect.
 * Holding power up opens the assisted limit to here, so full power buys speed, not height.
 */
const zeroClimbTilt = Math.acos(1 / climbThrust)
/** Assisted tilt at full stick with no power input: gentle at slow speed. */
const hoverTilt = (22.4 * Math.PI) / 180
/** Assisted tilt at full stick while holding power down. */
const descentTilt = (16 * Math.PI) / 180

/**
 * First-flight handling. About two minutes and 150 m is the target once you
 * are off the pad; change these, not the components, if a flight feels wrong.
 */
export const flightTuning = {
  mass: 1.8,
  gravity: physics.gravity,
  airDensity: earthSeaLevelDensity * physics.airDensityRatio,
  dragArea: 0.08,
  /** Game drag on ground speed, N/(m/s)²: full tilt with power held tops out near 19 m/s. */
  speedDrag: 0.0132,
  thrustToWeight,
  rotorTau: 0.34,
  collectiveRate: 0.45,
  /** Parked, holding power down empties the collective in about a third of a second. */
  groundCollectiveDrop: 3,
  /** Assisted: power down with the feet this close, m, cuts the rotor. A drop from here is ~1 m/s. */
  rotorCutClearance: 0.15,
  autoShutdownSeconds: 5,
  hoverCollectiveRate: 0.5,
  /**
   * Assisted, holding power up: the rotor stays at or under this (95%, climbThrust) until she
   * is falling. It opens to 100% as the sink goes from catchSinkFrom to catchSinkFull, m/s.
   */
  climbRotorMax: Math.sqrt(1 / catchReserve),
  catchSinkFrom: 0.5,
  catchSinkFull: 3,
  /** How fast the rotor comes back to catch a fall, per second. */
  catchRate: 8,
  /** Assisted hover (no Space or Shift): rotor stays at or under this. */
  hoverRotorMax: 0.9,
  /** Assisted, holding power down: rotor stays at or under this. */
  descentRotorMax: 0.8,
  /** Assisted pitch/roll: share of the lift lost to tilt that power makes up. */
  tiltLiftAssist: 1,
  /**
   * Assisted pitch/roll limit while holding power up: acos(1 / climbThrust),
   * about 37°, where that thrust holds altitude without climbing.
   */
  maxTilt: zeroClimbTilt,
  /** Share of maxTilt with no power input held: about 22°. */
  hoverTiltShare: hoverTilt / zeroClimbTilt,
  /** Share of maxTilt while holding power down: about 16°. */
  descentTiltShare: descentTilt / zeroClimbTilt,
  /**
   * On a gamepad the lean grows with speed, not with power: this share of maxTilt from a hover
   * (about 20°), to all of it at directTiltSpeed, m/s. Small corrections stay small, and a dash
   * still gets the full lean.
   */
  directHoverTilt: 0.54,
  directTiltSpeed: 8,
  /** Softens a part-held stick on a gamepad, as attitudeExpo does on the keyboard: held halfway she leans about a fifth as far as at full. */
  directExpo: 1.7,
  /** On a gamepad: the spring that levels her once the stick is let go. Unhurried, and it does not swing past level. */
  directReturnStiffness: 12,
  directReturnDamping: 6.9,
  /** On a gamepad: share of the auto-flare that is left. */
  directFlare: 0.5,
  /** On a gamepad: the trigger must be held this far down to cut the rotor. Held less, the rotor never drops below directRotorLeast, so it does not look or sound switched off. */
  directCutAt: 0.99,
  directRotorLeast: 0.6,
  attitudeStiffness: 90,
  attitudeDamping: 16,
  attitudeReturnStiffness: 11,
  attitudeReturnDamping: 1.9,
  attitudeFlickDamping: 15,
  /** 1 is linear. Higher values soften small sticks; full deflection is unchanged. */
  attitudeExpo: 1.45,
  /** Pitch/roll command growth at the first moment of a stick input, per second. */
  attitudeCommandRate: 2,
  /** Pitch/roll command growth once the input is already underway, per second. */
  attitudeCommandFull: 10,
  maxAttitudeRate: 2.5,
  maxYawRate: 1.6,
  manualYawRate: 3.6,
  /** Yaw acceleration at the first moment of a stick input, rad/s². */
  yawAccel: 4.2,
  /** Yaw acceleration once the turn is already moving, rad/s². */
  yawAccelFull: 14,
  /** Yaw rate at which acceleration has firmed up, rad/s. */
  yawAccelRamp: 0.85,
  /** How quickly yaw rate falls away after the stick is released, seconds. */
  yawTau: 0.11,
  groundEffect: 0.18,
  groundEffectHeight: 2.2,
  liftoffFactor: 1.06,
  groundSettle: 10,
  hardLandingSpeed: 3.0,
  hardLandingSlide: 4.2,
  hardLandingTilt: (14 * Math.PI) / 180,
  windX: 1.5,
  windZ: 0,
  windAccelX: 0.02,
  windAccelZ: 0,
  hoverVerticalGain: 1.3,
  flareGain: 3,
  assistedVerticalBand: 1.4,
  /**
   * Letting go of power up in a climb cuts the rotor by how fast she is rising, and it comes
   * back as she levels off. `climbCutGain` is the braking asked for per m/s of climb, 1/s, and
   * `climbCut` the most weight it drops, as a share: about 58% rotor from 2.3 m/s up, so a
   * 4 m/s climb takes about 3 s to level off.
   */
  climbCutGain: 0.9,
  climbCut: 0.55,
  /** How fast the rotor drops and returns doing that, per second. */
  climbCutRate: 2.5,
  /** How fast the rotor comes back when power down is let go well above flareHeight, per second. */
  descentReleaseRate: 0.9,
  /** The same three for power down pressed in a climb, or held until it cuts the rotor: quicker, since it was asked for. */
  descentCutGain: 1.6,
  descentCut: 0.85,
  descentCutRate: 5,
  /** Letting go of power up while leaning: how fast the lean eases back to the hover limit, rad/s. */
  tiltEaseRate: 0.25,
  /**
   * The speed the auto-flare brings a descent down to by the ground, m/s, well inside what
   * stock legs take (hardLandingSpeed). It works only below flareHeight, and never brings
   * back a rotor that a held power down has cut: that can be ridden into a crash.
   */
  assistedDescent: 1,
  /**
   * Above flareHeight a part-way power down sinks up to this fast, m/s. Below it the limit eases
   * to assistedDescent by descentSlowHeight, braking at descentBrake, m/s²: about 5.5 m/s
   * at 10 m, 4 m/s at 5 m.
   */
  assistedDescentMax: 14,
  descentSlowHeight: 0.5,
  descentBrake: 1.6,
  /**
   * Power down held fully for this long, seconds, cuts the rotor to nothing at any height.
   * It stays off until power down is let go.
   */
  descentCutSeconds: 1.5,
  /** Pressed again with the rotor slower than this, it is still cut: letting go for a moment does not start the wait over. */
  descentCutRotor: 0.3,
  /** Metres above descentSlowHeight over which the quicker descent response below comes in. Lower, the gentle one lands her. */
  descentQuickSpan: 8,
  assistedDescentSlew: 3.2,
  /** Up high: how fast holding power down builds the descent, m/s², the rotor's rate toward it, per second, and the speed error it acts on, m/s. */
  descentQuickSlew: 7,
  descentQuickRate: 1.8,
  descentQuickBand: 2.5,
  /** Lift the rotor gains from the air rushing up through it, per m/s of sink past descentLiftFrom: it catches the faster descent. */
  descentLift: 0.08,
  descentLiftFrom: 4,
  /**
   * The auto-flare's cushion: extra lift near the ground, per m/s of sink past assistedDescent,
   * for up to flareLiftSpan m/s. The flare starts below flareHeight, m, and the cushion is full
   * by flareFullHeight.
   */
  flareLift: 0.6,
  flareLiftSpan: 4,
  flareHeight: 10,
  flareFullHeight: 8,
  /** How quickly releasing Shift arrests a descent, m/s². */
  assistedRecoverSlew: 3.5,
  horizontalBleedTau: 8,
  manualAttitudeRate: 0.95,
  manualAttitudeTau: 0.045,
  /** Out-of-ground-effect hover draw: a full 10 Wh pack hovers about 107 s. */
  hoverPowerWatts: 336,
  /** Extra draw at speedPowerRef: about 1.1× hover at 11 m/s cruise, 1.7× flat out. */
  speedPowerGain: 0.2,
  /** Speed, m/s, where the extra draw equals speedPowerGain; about top speed. */
  speedPowerRef: 19,
  /** Extra draw grows with speed cubed, like parasite power. */
  speedPowerExponent: 3,
  contactFriction: 0.95,
  legFriction: 0.45,
  groundYawRotor: 0.3,
  contactRestitution: 0.02,
  inertia: 0.42,
  breakupSpeed: 5.8,
  breakupSlide: 9,
  legBreakImpulse: 2.8,
} satisfies FlightConfig

// The meshed patch is 200 m, and the noise continues past it so flight and later chunks can sample it.
export const terrainTuning = {
  size: 200,
  segments: 256,
  padRadius: 15,
  padFeather: 12,
  seed: 14,
  layers: [
    { wavelength: 90, amplitude: 0.42, octaves: 2 },
    { wavelength: 34, amplitude: 0.08, octaves: 2 },
  ],
  // Jezero's floor near the rover is a plain with 1–3 m hummocks. These stay
  // in that range. The one to the west is the first landing hill: a level top, still
  // far enough not to loom over the pad, with Percy in sight from the crest.
  hills: [
    { x: 10, z: -76, radius: 18, height: 3.2, yaw: 0.2, stretch: 2.5, seed: 3 },
    { x: 72, z: 28, radius: 16, height: 2.6, yaw: 1.15, stretch: 2.2, seed: 11 },
    { x: 93, z: -31, radius: 23, height: 4.1, yaw: -0.52, stretch: 1.85, seed: 15 },
    { x: 119, z: -57, radius: 13, height: 2.3, yaw: -1.18, stretch: 1.65, seed: 17 },
    // A broad level top (about 21 × 31 m) so a landing anywhere on it counts.
    { x: -78, z: -34, radius: 30, height: 7.4, yaw: 2.0, stretch: 1.5, seed: 19, flat: 0.35 },
    { x: -36, z: 74, radius: 15, height: 2.8, yaw: 0.55, stretch: 2.4, seed: 27 },
    { x: -112, z: -5, radius: 20, height: 4.8, yaw: -0.42, stretch: 1.9, seed: 34 },
    { x: -95, z: 54, radius: 26, height: 5.4, yaw: 1.28, stretch: 1.43, seed: 42 },
    { x: -15, z: 98, radius: 14, height: 2.1, yaw: 0.13, stretch: 2.9, seed: 47 },
    { x: 45, z: 113, radius: 24, height: 4.4, yaw: 0.87, stretch: 1.36, seed: 56 },
  ],
  rockWavelength: 26,
  rockOctaves: 3,
  rockThreshold: 0.62,
  // The rest of the map, low detail, around this patch. Layout lives in map.ts.
  map: mapLayout,
  // Full terrain only where the player is expected to fly; plain sand past it.
  playArea,
} satisfies TerrainConfig

export const cameraTuning = {
  fov: 50,
  near: 0.06,
  far: 6000,
  chaseDistance: 4.8,
  chaseHeight: 1.65,
  lookHeight: 0.38,
  follow: 4.5,
  droneHeight: 0.24,
  droneForward: 0.3,
  /** Onboard camera tilt below the nose, radians: rest (level), and the range the mouse aims through. */
  droneTilt: 0,
  droneTiltMin: -Math.PI / 2,
  droneTiltMax: Math.PI / 2,
  /** Radians of orbit per pixel of mouse movement. */
  lookSensitivity: 0.0022,
  /**
   * Chase orbit pitch. Below the horizon the camera meets the ground, slides in toward
   * Ginny and keeps turning up, so the low end is how far up you can look from the ground.
   */
  lookPitchMin: -1.4,
  lookPitchMax: 1.05,
  /**
   * With a load out on the winch, the chase camera goes back and up, and aims lower, by these
   * shares of the line, so Ginny, the load and the ground under it stay in the picture.
   */
  winchBack: 0.75,
  winchUp: 0.45,
  winchDown: 0.45,
  /** How fast it makes room for the line, 1/s. */
  winchEase: 3,
  /**
   * Coming in to land, the chase camera rises and aims lower by these shares of Ginny's height over
   * the pad or the ground, so the guide light's ring (guideLight.ts) is in the picture with her.
   */
  landingUp: 0.27,
  landingDown: 0.4,
  /** It leans no further from any higher than this, metres. */
  landingMost: 3,
  /** Only near a landing: it comes in over these heights above the pad or the ground, metres, and speeds across it, m/s. */
  landingHeight: { full: 5, none: 8 },
  landingSpeed: { full: 2, none: 4.5 },
  /** Climbing, it levels off again, over these speeds up, m/s: a takeoff looks ahead. */
  landingClimb: { full: 0.3, none: 1.5 },
  /** An orbit this far up from rest, radians, puts it off altogether: the player is looking at the sky. */
  landingLookUp: 0.3,
  /** How fast it leans and levels, 1/s. */
  landingEase: 1.8,
  /** Lowest the chase camera sits above the ground, metres. */
  groundClearance: 0.25,
  /** Metres the chase camera moves in toward Ginny per metre the orbit would put it underground. */
  groundPull: 0.7,
  /** Closest the chase camera comes to Ginny when pulled in by the ground, metres. */
  minChaseDistance: 1.9,
  /** How fast the chase camera swings back behind the craft, 1/s. Higher is snappier. */
  recenterRate: 2.5,
  /**
   * Seconds after the last mouse orbit before the chase camera starts swinging
   * back behind Ginny while a flight control is held. Long enough to look around.
   */
  recenterDelay: 2,
  /**
   * Onboard camera zoom (src/game/zoom.ts): 1× is the 50° lens, and all the
   * stock camera has (zoomStockMax). The Telephoto lens and the Long lens raise the top
   * (`maxZoom` in upgrades.json). Each wheel notch multiplies
   * or divides by zoomWheelStep; held = / - change it by zoomKeyRate times a second.
   */
  zoomStockMax: 1,
  zoomWheelStep: 1.15,
  zoomKeyRate: 2,
} as const

export const inputTuning = {
  deadzone: 0.16,
  /** The gamepad's right stick, held over, turns the view as fast as this many pixels of mouse a second. */
  padLookSpeed: 1000,
  /** A direction held in a window steps again after the first wait, then at the second, s. */
  padRepeatDelay: 0.4,
  padRepeat: 0.11,
  /** The right stick scrolls a window, and the left stick pans the map, this many pixels a second. */
  padScrollSpeed: 1100,
  padPanSpeed: 600,
  /** With a gamepad in use, moving the mouse this many pixels at once brings the cursor back. */
  mouseTakesOver: 40,
  /** The triggers zoom the map this many times a second. */
  padMapZoom: 3,
} as const

export const presentation = {
  /** Long enough to see a snapped leg and the tip that follows. */
  crashHoldSeconds: 3.6,
  /** The pieces need a moment to hit the ground. */
  breakupHoldSeconds: 5.2,
  /** A finished mission stays marked complete on the board this long, real ms. The other missions stay listed. */
  completeHoldMs: 3500,
  /** The Insight chip leaves the finished card after this long, real ms. */
  insightFlyDelayMs: 500,
  /** The chip's flight to the Insight counter, real ms. */
  insightFlyMs: 900,
} as const

/** Visual rotor motion. The mesh itself is the NASA model, in metres. */
export const droneVisual = {
  rotorRadius: 0.6,
  /** Radians per second at full rotor speed. Fast enough to read as spinning. */
  spin: 46,
  /**
   * Lift the belly camera onto the body, metres along her up. The carbon-fiber
   * housing is hidden in the scene because it still reads as a pale ring.
   */
  cameraSeat: 0.014,
  /** Her small motions (src/game/craftMotion.ts, src/scene/ginnyMotion.ts). Metres, radians and seconds. */
  motion: {
    /**
     * The rotors coast down: share of their speed lost a second, and a steady drag that stops them.
     * `struck` is how quickly a crash stops them, 1/s.
     */
    coast: { drag: 1.3, friction: 0.07, struck: 7 },
    /** Blade tips: how far they hang at rest and bend up at full speed. `pitch` is how far the blades turn with full collective. */
    blades: { droop: 0.02, cone: 0.026, pitch: 0.16 },
    /** The rotor discs lean ahead of the craft with the stick, radians at full stick, and how quickly, 1/s. */
    disc: { lean: 0.06, rate: 14 },
    /** Shaking on the ground as the rotors run up: at this rotor speed, this wide, metres and radians at its worst. */
    shake: { at: 0.2, width: 0.1, trace: 0.05, metres: 0.0011, tilt: 0.0045 },
    /**
     * Her legs are springs. `hang` is how far they stretch with no weight on them; a landing
     * squashes them by `kick` of its speed, at most `most`; the swing is `rate`, rad/s, and
     * `damping` a share of critical.
     */
    legs: { hang: 0.007, kick: 0.45, most: 0.034, rate: 24, damping: 0.34 },
    /** Whip antennas: radians per m/s² of the craft's push, their swing, rad/s, and damping. */
    whip: { push: 0.012, rate: 30, damping: 0.13, most: 0.3, shake: 0.05 },
    /** The status light on the back edge of the panel: seconds between blinks, and how long one lasts. */
    led: { every: 2.6, blink: 0.14, size: 0.004, glow: 0.018 },
  },
} as const

/**
 * Percy parked about 4.1 m south-south-east of the pad (inside its arm reach),
 * nose toward the pad and up its route to the flats (north-north-west), so Ginny
 * on the pad faces its front and it sets off without turning round. Yaw is
 * headingYaw toward the pad.
 */
export const roverPlacement = {
  x: 2.34,
  z: 3.37,
  yaw: Math.atan2(2.34, 3.37),
} as const

/**
 * Wheel centres in the placed rover's frame. Measured from perseverance.glb
 * after its 180° root rotation. Half-extents cover the tyre, plus a small gap.
 */
export const roverWheels = [
  { x: -1.184, z: 0.09 },
  { x: 1.184, z: 0.09 },
  { x: -1.062, z: 1.165 },
  { x: 1.062, z: 1.165 },
  { x: -1.062, z: -1.095 },
  { x: 1.062, z: -1.095 },
] as const

const wheelFoot = { hx: 0.19, hz: 0.28 }

function wheelKeepOut(localX: number, localZ: number): RockKeepOut {
  const yaw = roverPlacement.yaw
  const cos = Math.cos(yaw)
  const sin = Math.sin(yaw)
  return {
    kind: 'box',
    x: roverPlacement.x + localX * cos + localZ * sin,
    z: roverPlacement.z - localX * sin + localZ * cos,
    hx: wheelFoot.hx,
    hz: wheelFoot.hz,
    yaw,
  }
}

/** Feet reach about 0.41 m from the origin, so the disc covers the whole stance. */
export const spawnKeepOuts: readonly RockKeepOut[] = [
  { kind: 'circle', x: 0, z: 0, radius: 0.5 },
  ...roverWheels.map((wheel) => wheelKeepOut(wheel.x, wheel.z)),
]

export type FlightLevaValues = {
  maxTiltDeg: number
  rotorTau: number
  thrustToWeight: number
  speedDrag: number
  speedPowerGain: number
  groundEffect: number
  wind: number
  hardVertical: number
  hardSlide: number
  hardTiltDeg: number
  chaseDistance: number
  chaseHeight: number
}

export const defaultFlightLeva: FlightLevaValues = {
  maxTiltDeg: (flightTuning.maxTilt * 180) / Math.PI,
  rotorTau: flightTuning.rotorTau,
  thrustToWeight: flightTuning.thrustToWeight,
  speedDrag: flightTuning.speedDrag,
  speedPowerGain: flightTuning.speedPowerGain,
  groundEffect: flightTuning.groundEffect,
  wind: flightTuning.windAccelX,
  hardVertical: flightTuning.hardLandingSpeed,
  hardSlide: flightTuning.hardLandingSlide,
  hardTiltDeg: (flightTuning.hardLandingTilt * 180) / Math.PI,
  chaseDistance: cameraTuning.chaseDistance,
  chaseHeight: cameraTuning.chaseHeight,
}

export type FlightViewConfig = {
  flight: FlightConfig
  chaseDistance: number
  chaseHeight: number
}

export function viewConfigFromLeva(values: FlightLevaValues): FlightViewConfig {
  const windScale = flightTuning.windAccelX === 0 ? 0 : values.wind / flightTuning.windAccelX
  return {
    chaseDistance: values.chaseDistance,
    chaseHeight: values.chaseHeight,
    flight: {
      ...flightTuning,
      maxTilt: (values.maxTiltDeg * Math.PI) / 180,
      rotorTau: values.rotorTau,
      thrustToWeight: values.thrustToWeight,
      speedDrag: values.speedDrag,
      speedPowerGain: values.speedPowerGain,
      groundEffect: values.groundEffect,
      windX: flightTuning.windX * windScale,
      windAccelX: values.wind,
      hardLandingSpeed: values.hardVertical,
      hardLandingSlide: values.hardSlide,
      hardLandingTilt: (values.hardTiltDeg * Math.PI) / 180,
    },
  }
}

/** Browser save. The snapshot is the last visit to the rover. */
export const saveConfig = {
  key: 'ginny-save',
  /**
   * The resume point: the campaign as it was at Ginny's last safe landing, wherever
   * that was, so closing the tab never loses finished work. A crash still goes back
   * to just before the last flight (`key` is the save at Percy).
   */
  resumeKey: 'ginny-resume',
  /** Least real seconds between resume writes while parked. */
  resumeEverySeconds: 2,
  schemaVersion: 4,
} as const
