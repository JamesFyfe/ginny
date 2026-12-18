/**
 * Percy's drive along the route: where it stops, how fast it rolls,
 * when it may roll, and the ground the rock scatter keeps clear for its wheels.
 * World metres from the pad: x east, z south.
 */
import type { RockKeepOut } from '../game/rocks.ts'
import { plan, roverRoutePlan, routeStops, type PlanPoint } from './map.ts'
import { departures } from './departures.ts'
import { roverPlacement } from './tuning.ts'
import { timeTuning } from './time.ts'

export type RoverStopDef = {
  name: string
  /** Plan point ([east, north] metres) of the route vertex the rover parks on. Null for the rover's own start beside the pad. */
  at: PlanPoint | null
  /** Missions that must be complete before the rover leaves. Null holds it here (later content). */
  departAfter: readonly string[] | null
  /** The rover does not leave before this sol. */
  departSol?: number
}

export const roverTuning = {
  /**
   * Game metres per game second: 0.75 m/s as seen on screen at timeTuning.clockRate.
   * Not the real rover's pace; a steady crawl that is often seen moving.
   */
  speed: 0.75 / timeTuning.clockRate,
  /**
   * Local hours, from time.ts clockAt. The rover only rolls inside this window, just
   * after sunrise (about 05:50) to near sunset (about 18:15): 37 real minutes, about 1.6 km.
   */
  driveStartHour: 6,
  driveEndHour: 18,
  /** Metres either side of a corner over which the heading swings to the next leg. */
  turnBlend: 2.5,
  /** Half the wheelbase and half the track, for sampling the ground tilt. */
  footHalfLength: 1.15,
  footHalfWidth: 1.1,
  /**
   * Stop for Ginny only when she is really in the way: on the line ahead, within this many
   * metres of the track centre (half the rover's width over the tyres, 1.35, plus her
   * rotor radius, 0.6, and a little margin). Beside the track she can sit close and it rolls past.
   */
  yieldHalfWidth: 2.2,
  /** Metres from the rover's centre to where its nose stops short of Ginny. */
  yieldGap: 4.2,
  /** How far ahead the rover looks for Ginny along the track. */
  yieldLookahead: 25,
  /** Ginny hovering higher than this above the ground passes over the mast. */
  yieldMaxAgl: 4,
  /** Ginny within this many horizontal metres of its centre is on its deck pad (or over it), never in its way. */
  yieldOnBody: 1.6,
  /** Rock-free corridor radius along the track: half the rover's width plus a margin. */
  corridorRadius: 1.9,
  /** Past this many horizontal metres the HUD shows which way the rover is. */
  hintBeyond: 40,
  /** Rolling radius of the wheels, metres, for spinning them as it drives. */
  wheelRadius: 0.262,
  /** After the workshop closes and any install or cleaning is done, seconds before Percy picks its work back up. */
  resumeSeconds: 2,
  /**
   * Setting off again after that: the head turns to face ahead first (giving up after
   * faceAheadMaxSeconds), then the drive ramps from a stop to full speed over this many seconds.
   */
  startRampSeconds: 3,
  faceAheadMaxSeconds: 4,
  /**
   * After a science stop's work, drive-window game seconds Percy stays parked while its
   * arm folds away: 25 real seconds. A rule of the game, not the animation: Percy drives
   * on when it is up, whatever the arm model is doing.
   */
  stowSeconds: 25 * timeTuning.clockRate,
} as const

/** What Percy does when it stops on a drive. Each kind has its own arm motion. */
export type RoverScienceKind = 'abrade' | 'drill' | 'proximity'

export type RoverScienceDef = {
  /** Leg index: 0 is the pad to stop 1, 1 is stop 1 to stop 2, and so on. */
  leg: number
  /** Fraction of the way along that leg. */
  at: number
  kind: RoverScienceKind
  /**
   * How long it works there, in drive-window game minutes. Night pauses the work, like
   * driving. Every stop is scienceMinutes: 2 real minutes awake.
   */
  minutes: number
  /** A find this stop makes (src/content/finds.json id), which can open missions. Made when the work finishes. */
  find?: string
  /**
   * Worked at the stop that starts this leg, as soon as Percy arrives there, before
   * and whatever its departure (`at` is ignored). It runs on the wall clock, day or
   * night: SuperCam's microphone does not need the drive window.
   */
  onArrival?: boolean
}

/** Game minutes of every science stop's work: 2 real minutes awake. */
export const scienceMinutes = (2 * 60 * timeTuning.clockRate) / 60

/**
 * Science stops on the drive. Percy parks, unstows its arm and works the rock in
 * front of its wheels, then stows and drives on. Missions can ask for a picture
 * of it at work (`roverWorking` on a shot).
 */
export const roverScienceStops: readonly RoverScienceDef[] = [
  { leg: 0, at: 0.48, kind: 'abrade', minutes: scienceMinutes },
  { leg: 1, at: 0.3, kind: 'abrade', minutes: scienceMinutes, find: 'pebbles' },
  { leg: 1, at: 0.72, kind: 'drill', minutes: scienceMinutes },
  { leg: 2, at: 0.5, kind: 'abrade', minutes: scienceMinutes, find: 'olivine-sand' },
  { leg: 3, at: 0.4, kind: 'drill', minutes: scienceMinutes, find: 'carbonate-vein' },
  { leg: 4, at: 0.55, kind: 'proximity', minutes: scienceMinutes },
  { leg: 5, at: 0.5, kind: 'abrade', minutes: scienceMinutes, find: 'hematite' },
  { leg: 6, at: 0.45, kind: 'drill', minutes: scienceMinutes, find: 'opal' },
  { leg: 7, at: 0.5, kind: 'proximity', minutes: scienceMinutes, find: 'sinter-texture' },
  // At Sinter (stop 8): a close look at the terrace while SuperCam zaps it; the microphone picks up the tone.
  { leg: 8, at: 0, kind: 'proximity', minutes: scienceMinutes, find: 'the-tone', onArrival: true },
  { leg: 8, at: 0.5, kind: 'abrade', minutes: scienceMinutes },
  { leg: 9, at: 0.45, kind: 'drill', minutes: scienceMinutes, find: 'tone-summit' },
]

/**
 * The daily drive (docs/percy.md): like a real rover team's plan, Percy drives a
 * set distance each sol, then parks for the sol and goes on at the next drive
 * window. Metres count driving only; science stops are extra. Leaving a stop
 * starts a fresh plan, so a departure inside the window always rolls at once.
 */
export const roverDailyDrive = {
  /** Open ground, metres a sol. Above any open leg: Percy drives each one through in a sol. */
  open: 1500,
  /** Rough, scouted legs, metres a sol: the a'a leg (about 1.1 km) still fits in one. */
  rough: 1000,
  /**
   * Percy finishes the leg instead of parking when what would be left after the
   * day's limit is under this share of the limit, so it never parks a stone's throw short.
   */
  finishSlack: 0.25,
} as const

export type RoverLegKind = 'open' | 'rough'

/** Rough legs, by leg index (leg 2 is stop 2 to stop 3): Knolls → Quarry rim, canyon mouth → canyon head, Umbra → foothills. */
export const roverRoughLegs: readonly number[] = [2, 6, 9]

/**
 * Legs planned as a number of sols instead of metres a sol: the day's limit is the
 * leg's length over this. The canyon leg is 3 km, more than one drive window holds,
 * so it is two sols on the graded track: Percy reaches the canyon head while Ginny flies the canyon.
 */
export const roverLegSols: Readonly<Record<number, number>> = { 6: 2 }

export function roverLegKind(leg: number): RoverLegKind {
  return roverRoughLegs.includes(leg) ? 'rough' : 'open'
}

/** Metres Percy may drive a sol on leg `leg`, `length` metres long. */
export function roverDailyMetres(leg: number, length: number): number {
  const sols = roverLegSols[leg]
  if (sols != null && sols > 0) return length / sols
  return roverDailyDrive[roverLegKind(leg)]
}

/** Phrases for notices and the board. */
export const roverScienceText: Record<RoverScienceKind, { start: string; doing: string }> = {
  abrade: { start: 'Percy has stopped to abrade a rock.', doing: 'abrading a rock' },
  drill: { start: 'Percy has stopped to drill a core sample.', doing: 'drilling a core' },
  proximity: { start: 'Percy has stopped for a close look at a rock.', doing: 'studying a rock up close' },
}

/**
 * Off the pad first. The route on the map starts at the helicopter's pad, and
 * the rover is parked just south-south-east of it, already facing up the route,
 * so it bears west round the helicopter (about 3.7 m clear) before heading
 * north-north-west for Silt Flats.
 */
export const padExit: readonly { x: number; z: number }[] = [{ x: -6, z: 5 }]

/** Stop 0 is the pad; then the nine route stops from docs/map.md. */
export const roverStops: readonly RoverStopDef[] = [
  // Percy sets off from the pad once the required pad missions are done (docs/missions.md).
  { name: 'Landing pad', at: null, departAfter: departures[0] ?? null },
  ...routeStops.map((stop, index) => ({
    name: stop.name.replace(/^\d+\s*·\s*/, ''),
    at: stop.at,
    departAfter: departures[index + 1] ?? null,
  })),
]

/** The line the wheels follow: the parked spot, off the pad, then the map route after the pad vertex. */
export const roverDriveLine: readonly { x: number; z: number }[] = [
  { x: roverPlacement.x, z: roverPlacement.z },
  ...padExit,
  ...roverRoutePlan.slice(1).map((point) => plan(point)),
]

/** Rocks kept off the rover's driving line. Pebbles and cobbles may still lie under the wheels. */
export const routeKeepOuts: readonly RockKeepOut[] = roverDriveLine.slice(1).map((b, index) => {
  const a = roverDriveLine[index]
  return { kind: 'segment', ax: a.x, az: a.z, bx: b.x, bz: b.z, radius: roverTuning.corridorRadius, loose: true }
})

/** Percy's arm in the scene: how fast its joints turn and where it works. */
export const roverArmTuning = {
  /** Joint speed while doing science, rad/s: slow and deliberate. */
  scienceSpeed: 0.35,
  /** Joint speed while cleaning Ginny, rad/s, so the whole job takes seconds. */
  cleanSpeed: 1.1,
  /** Joints slow down over their last this-many radians, so moves settle rather than stop dead. */
  easeAngle: 0.25,
  /**
   * The ready pose every unfold and fold passes through: the tool over the ground in
   * front, in the rover's frame (x right, y up from the wheels' contact, z back).
   */
  ready: { x: -0.45, y: 0.85, z: -2.3 },
  /**
   * Joint groups, by index into armJoints (shoulder turn, shoulder lift, elbow, wrist,
   * turret), moved one group at a time between the stow and the ready pose. Folding
   * runs the unfold backwards. The stowed turret sits over the shoulder, so the arm
   * first swings out from the body, then lifts and opens the elbow together (the
   * forearm rolling up over the top), and turns the wrist last. Any other start
   * drags the turret or forearm through the shoulder.
   */
  unfoldOrder: [[0], [1, 2], [3, 4]] as readonly (readonly number[])[],
  /** Seconds a fold or unfold stage may run before its joints are set to the goal, so it can never hang. */
  stageTimeout: 8,
  foldOrder: [[3, 4], [1, 2], [0]] as readonly (readonly number[])[],
  /** Where the tool works the ground, in the rover's frame: x right, z back (nose is -z). */
  workSpot: { x: -0.5, z: -2.05 },
  /** Close-up spots WATSON visits in turn, metres from workSpot, and seconds at each. */
  proximitySpots: [
    { x: 0, z: 0 },
    { x: 0.22, z: -0.12 },
    { x: -0.18, z: 0.1 },
  ],
  proximitySeconds: 14,
  /** Height of Ginny's solar panel above its feet, metres. */
  panelHeight: 0.47,
  /** Height of the sample box under Ginny's body above her feet, metres: where the hand-over reaches. */
  sampleBoxHeight: 0.15,
  /** The air jet aims at the panel from this far off when the arm can reach. */
  jetStandoff: 0.45,
  /** Joint speed while fitting an upgrade, rad/s: brisk, since the install is short. */
  installSpeed: 1.4,
} as const

/**
 * Ginny parked near Percy, once she calls it over (opens the workshop, or asks for a
 * charge): it turns its nose to her and, if she is short of the spot, drives up to it,
 * so its arm and charge arm reach her from the front, clear of the mast, RTG and
 * antenna. It leaves its route by at most maxOffset, and goes back to the route before
 * it drives on. Real seconds and metres.
 */
export const roverVisitTuning = {
  /**
   * Off: Ginny uses Percy from its deck pad (roverPadTuning), so it never turns and
   * drives up to her. On restores the old visit, for Ginny landed on the ground beside it.
   */
  comeOver: false,
  /**
   * Off: Percy never stops and waits for Ginny landed near it (campaignTuning.besideWaitSeconds);
   * with her on the pad it carries on with its drive and science. Yielding to her on the track stays.
   */
  holdForGinny: false,
  /**
   * Seconds a change of mind must last before Percy acts on it: she spins the rotors up
   * (or stops them) and it sits a moment first, so toggling them does not send it
   * back and forth. Opening the workshop or asking for a charge skips it.
   */
  settleSeconds: 2.5,
  /** Ginny parked this close (horizontal metres from its centre) and Percy comes over. Past armRadius, so a near miss still gets it. */
  radius: 6,
  /** Where it stops: Ginny's centre this far ahead of its centre. Nose and wheels reach about 1.45 m, her rotors about 0.65 m. */
  standoff: 2.8,
  /**
   * Closer than this and turning in place could sweep a corner (about 1.97 m out) into
   * her rotors, so it backs off along the line to her first.
   */
  turnClear: 2.7,
  /** Farthest it strays from its route, metres. */
  maxOffset: 3.5,
  /** Drive speed, m/s, and turn rate, rad/s, slowing over the last easeMetres and easeAngle. */
  speed: 0.6,
  turnRate: 0.6,
  easeMetres: 0.5,
  easeAngle: 0.35,
  /** Settled within these; it only sets off again past the larger start values, so it does not fidget. */
  doneMetres: 0.03,
  doneAngle: 0.02,
  startMetres: 0.2,
  startAngle: 0.12,
} as const

/**
 * Ginny's landing pad on Percy's rear deck: a flat plate on four short posts, clear
 * of the antennas below it. She lands on it, rides on it while Percy drives, and uses
 * Percy only from it (charge, hand-over, workshop, cleaning, the save). Static for now.
 * Rover frame (x right, y up from the wheels' contact, z back), metres. Her feet span
 * 0.58 m and her rotors 1.2 m; the mast head is about 1.1 m from the pad's centre.
 */
export const roverPadTuning = {
  /** Centre of the plate's top. The tallest antenna under it (UHF) reaches 1.85 m. */
  x: 0,
  y: 1.9,
  z: 0.7,
  /** Half the plate's size: room for her feet with a margin either way. */
  halfX: 0.55,
  halfZ: 0.55,
  thickness: 0.04,
  /** The collision block under the plate reaches down to here, into the deck, so nothing slips under it. */
  baseY: 1.45,
  /** Counts as on the pad: feet within this far past the plate's edge, origin within this height of its top. */
  edgeMargin: 0.1,
  heightBelow: 0.08,
  heightAbove: 0.12,
  /** The RTG (the model's 'rtg' node) moves back and down out from under the plate, metres in the rover's frame. */
  rtgOffset: { y: -0.25, z: 0.4 },
  plateColour: '#8d8a84',
  postColour: '#3a3936',
  postRadius: 0.025,
} as const

/**
 * Percy's charge arm: a slim telescoping boom on a swivel post at the front of the
 * deck, behind the mast and right of the stowed robotic arm, carrying the RTG's power.
 * It is separate from the robotic arm (which fits upgrades, cleans the panel and takes
 * samples). With Ginny on the deck pad, the post rises above her mast, the boom swings
 * round level from across the deck to point back at her, then pitches down a little as
 * it telescopes out and docks on top of her mast, above her rotors, over
 * campaignTuning.chargeLinkSeconds. Percy's power flows once it is in.
 * Positions are in the rover's frame (x right, y up from the wheels' contact, z back),
 * measured from perseverance.glb: the deck top is at 1.13 m.
 */
export const roverChargeArmTuning = {
  /** Foot of the swivel, on the deck: 0.55 m from the mast's foot (x 0.48, z -0.84). */
  mount: { x: 0.1, y: 1.13, z: -0.45 },
  /**
   * Swivel post: the boom pivots this far above the mount, stowed and raised. Raised,
   * the pivot (2.68 m) is above Ginny's port on the pad (2.5 m), so the boom reaches back
   * over her rotors (2.2 to 2.4 m) and never cuts them.
   */
  postHeight: 0.12,
  postRaised: 1.55,
  postRadius: 0.045,
  /**
   * Stowed: lying level across the deck to the left (yaw from +z, radians), in front of
   * the pad, so it rises clear of the plate.
   */
  stowYaw: -Math.PI / 2,
  stowPitch: 0,
  /**
   * The boom never swings through this yaw: the mast, seen from the mount. It goes the
   * other way round, over the left of the deck.
   */
  mastYaw: Math.atan2(0.38, -0.39),
  /** Nested tubes, widest first; each this long, keeping `overlap` metres inside the next when fully out (5 m). */
  segments: 7,
  segmentLength: 0.8,
  overlap: 0.1,
  radiusOuter: 0.028,
  radiusInner: 0.011,
  tubeColour: '#d9d5cc',
  /**
   * The plug on the end, and where on Ginny it docks: on top of her mast, above the
   * solar panel (0.56 m) and the rotors (0.48 m, 0.55 m out), so the boom comes down
   * on her from above and never cuts the blades.
   */
  plugLength: 0.07,
  plugRadius: 0.02,
  plugColour: '#c9a24a',
  portHeight: 0.6,
  /** The plug stops this far from her centre line, toward Percy. */
  portInset: 0.04,
  /** Shares of the link time: the post rises, then the boom swings round level; the rest pitches down and telescopes out. */
  riseShare: 0.15,
  swingShare: 0.3,
  /** Seconds to pull back in and lie down again once unplugged. */
  retractSeconds: 1.4,
  /**
   * Power pulses running down the boom while Percy charges her: count, and speed in
   * metres a second at the stock charge; faster and brighter with each Charge link.
   */
  pulseCount: 4,
  pulseSpeed: 2.2,
  pulseRadius: 0.022,
  pulseColour: '#8ff0ff',
  /** Glow round the plug while power flows, metres, and how fast it throbs (Hz at the stock charge). */
  glowRadius: 0.06,
  glowHz: 1.6,
} as const

/**
 * Percy's remote-sensing mast. The model ships with it folded flat on the deck,
 * so it is stood up at load. The head pans and tilts: it watches Ginny when she
 * is close and otherwise glances around the plain.
 */
export const roverMastTuning = {
  /** Deploy: radians about the hinge node's own y axis, from the stowed pose to upright. */
  deployAngle: Math.PI / 2,
  /** Which way the camera face points once the mast is up, before any pan, in the model's frame (nose is -z). */
  face: { x: -0.84, z: 0.54 },
  /**
   * Ginny closer than this to the mast head, metres, and the head turns to her. Idle, it
   * follows her the whole time; busy (driving, or working a rock), it looks for
   * glimpseSeconds and goes back to its job for a gap before looking again.
   */
  watchRange: 10,
  glimpseSeconds: 3,
  glimpseGap: { min: 12, max: 25 },
  /** Point on Ginny the head looks at, metres above her feet. */
  lookHeight: 0.3,
  /** Head speeds, rad/s. Tracking is brisk; idle glances are slow. */
  trackSpeed: 1.6,
  glanceSpeed: 0.55,
  /** Joints slow over their last this-many radians. */
  easeAngle: 0.3,
  /** Tilt limit either side of level, radians. */
  tiltLimit: 1.2,
  /** Idle glances: seconds between them, and where on the ground they land (metres, and radians off the nose). */
  glanceSeconds: { min: 3.5, max: 9 },
  glanceDistance: { min: 4, max: 18 },
  glanceBearing: 1.6,
  /** Now and then it looks well behind instead. */
  lookBackChance: 0.15,
} as const

/** Lights Percy really carries: the white LEDs around WATSON and PIXL's flood lamps, on while it images a rock up close. */
export const roverLedTuning = {
  /** Seconds lit, then seconds dark, while a close-up study runs: one exposure each cycle. */
  onSeconds: 2.2,
  offSeconds: 1.6,
  colour: '#f4f6ff',
  /** LED dots around the lens, and how far out from the tool point, metres. */
  count: 6,
  ringRadius: 0.035,
  dotSize: 0.006,
  /** Soft pool of light on the rock under the tool, metres. */
  poolRadius: 0.16,
  poolOpacity: 0.35,
} as const

/** What the arm does at each spot while it fits an upgrade, in turn. */
export type InstallPhase = 'cut' | 'weld' | 'fit'

/**
 * Fitting an upgrade on Ginny. The arm moves between spots on the part being
 * fitted, cutting with a laser, welding, and pressing the part home, a step every
 * stepSeconds of real time. Spots are in Ginny's frame from its feet: x right,
 * y up, z back. Standoffs are how far the tool holds off the spot.
 */
export const installTuning = {
  stepSeconds: 1.1,
  phases: ['cut', 'weld', 'fit'] as readonly InstallPhase[],
  standoff: { cut: 0.12, weld: 0.035, fit: 0.07 } as Record<InstallPhase, number>,
  /** The last share of the install only presses the part home: no sparks. */
  fitFrom: 0.85,
  spots: {
    body: [
      { x: 0, y: 0.2, z: 0.12 },
      { x: 0.05, y: 0.24, z: 0.12 },
      { x: -0.05, y: 0.16, z: 0.12 },
    ],
    panel: [
      { x: 0.12, y: 0.52, z: 0.02 },
      { x: -0.14, y: 0.52, z: 0.05 },
      { x: 0.02, y: 0.56, z: -0.04 },
    ],
    legs: [
      { x: 0.26, y: 0.08, z: 0.24 },
      { x: -0.26, y: 0.08, z: 0.24 },
      { x: 0.26, y: 0.08, z: -0.24 },
      { x: -0.26, y: 0.08, z: -0.24 },
    ],
    rotors: [
      { x: 0.45, y: 0.42, z: 0.1 },
      { x: -0.38, y: 0.36, z: -0.18 },
      { x: 0.08, y: 0.42, z: 0.46 },
    ],
  },
  /** Sparks per second while the tool is on the spot, and how they fly. */
  sparks: { cut: 70, weld: 110, speed: 1.8, life: 0.45, size: 0.014 },
  sparkColour: {
    cut: { r: 1, g: 0.55, b: 0.2 },
    weld: { r: 1, g: 0.92, b: 0.75 },
  },
  /** The weld's flicker and the laser's glow, as point-light intensity. */
  weldLight: 1.6,
  cutLight: 0.6,
} as const

export type InstallArea = keyof typeof installTuning.spots

/**
 * The arm's jobs on Ginny (cleaning, the sample hand-over), in seconds: unfold and
 * reach (as long as it takes, up to reachTimeout), then the puff or hand-over from
 * blowStart to blowEnd, then let go. The fold back follows.
 */
export const cleanTiming = {
  blowStart: 3.2,
  blowEnd: 6,
  done: 6.4,
  /** Real seconds the reach may take before the puff starts from wherever the tool is. */
  reachTimeout: 12,
  /** The tool counts as at Ginny within this many metres, or once the arm has stopped moving. */
  reachDistance: 0.6,
} as const
