/**
 * Percy's drive along the route: where it stops, how fast it rolls,
 * when it may roll, and the ground the rock scatter keeps clear for its wheels.
 * World metres from the pad: x east, z south.
 */
import type { RockKeepOut } from '../game/rocks.ts'
import { lineCumulative, roundPoint } from '../game/roundLine.ts'
import { plan, roverRoutePlan, routeStops, type PlanPoint } from './map.ts'
import { departures } from './departures.ts'
import { areaName, percyHolds } from './holds.ts'
import { roverPlacement } from './tuning.ts'
import { timeTuning } from './time.ts'
import type { UpgradePart } from '../game/upgrades.ts'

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
   * On-pace cruise, game metres per game second: 0.75 m/s as seen on screen at
   * timeTuning.clockRate. Mission pace (roverPaceTuning) scales this; it is no
   * longer the only speed. Not the real rover's pace; a steady crawl that is
   * often seen moving.
   */
  speed: 0.75 / timeTuning.clockRate,
  /**
   * For a driving picture Percy waits this far short of its site, metres along the route, and
   * rolls on to it only while Ginny films it: about 40 s of driving, for a clip of 8.
   */
  photoWaitMetres: 40,
  /** Ginny is filming Percy, for that, within this many metres of it. */
  filmedWithin: 150,
  /**
   * Local hours, from time.ts clockAt. The rover only rolls inside this window.
   * Sleep-until-morning wakes just before the window opens (campaignTuning.morningLeadHours);
   * it closes at 18:00, a little before sunset (about 18:15), and the sleep is offered
   * once Percy has stopped (eveningDelayHours). About 24 real minutes and 1.1 km a sol.
   */
  driveStartHour: 6.5,
  driveEndHour: 18,
  /**
   * Metres either side of a corner over which Percy rounds it (game/roundLine.ts). Longer gives
   * wider bends, but strays further from the gentle ground plan-route.ts picked: map.test.ts
   * checks the side slope along the rounded line, and 10 is already too steep in places.
   */
  cornerReach: 8,
  /** Metres over which it swings out of its parked pose by the pad onto the first leg. */
  startTurn: 5,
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
  /** Parked lower than this above the ground she is not on its deck, whatever is over her. */
  yieldOnBodyMinAgl: 1,
  /**
   * Percy's outline on the ground from its centre, metres: over the tyres to the sides,
   * the front tyres ahead, the RTG behind. physics.ts has the same shape in boxes.
   */
  footprint: { side: 1.374, front: 1.375, back: 1.75 },
  /**
   * Nearer to that outline than this (her rotor radius, 0.6, and a little), Percy does not
   * come any closer to her from any side: it looks yieldSweep metres down its track for
   * where a turn would swing a corner into her.
   */
  yieldClear: 0.75,
  yieldSweep: 6,
  /** Rock-free corridor radius along the track: half the rover's width plus a margin. */
  corridorRadius: 1.9,
  /** A rounded corner this many metres off the planned one gets a rock-free corridor of its own. */
  cornerCutFrom: 0.35,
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
  /** Slowing to a stop when the pad comes out for Ginny, or for a job with the arm, real seconds. */
  stopRampSeconds: 1.2,
  /**
   * After a science stop's work, drive-window game seconds Percy stays parked while its
   * arm folds away: 25 real seconds. A rule of the game, not the animation: Percy drives
   * on when it is up, whatever the arm model is doing.
   */
  stowSeconds: 25 * timeTuning.clockRate,
} as const

/**
 * Mission pace (docs/percy.md). Percy tracks how far it is from the active
 * mission's hold. Ahead: slower, extra science. Behind: a bit faster, skip
 * ordinary science (finds still happen). On pace: cruise and the usual stops.
 * Daily limits stay as a night-and-sol backstop.
 */
export const roverPaceTuning = {
  /** Metres from the hold that still count as on pace. */
  onPaceMetres: 80,
  /** Screen m/s when Percy is ahead of the hold and still driving on. */
  aheadSpeed: 0.45,
  /** Screen m/s when Percy is behind the hold. Waiting on Percy is the worst case. */
  behindSpeed: 0.95,
  /**
   * Timed holds (a mission with `holdAt`, docs/percy.md): Percy drives to the hold over
   * about the mission's expected minutes, within these screen m/s.
   */
  timedMinSpeed: 0.35,
  timedMaxSpeed: 2.3,
  /** Needing more than this, screen m/s, counts as behind: ordinary science is skipped. */
  timedBehindAbove: 1,
  /**
   * Share of a mission's expected minutes Percy aims to arrive in, so a quick player
   * waits less and a steady one finds Percy just there.
   */
  timedLead: 0.8,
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
  // Pebbles on the drive into the hills, so Rounded pebbles can open as Percy arrives.
  { leg: 1, at: 0.82, kind: 'abrade', minutes: scienceMinutes, find: 'pebbles' },
  { leg: 1, at: 0.45, kind: 'drill', minutes: scienceMinutes },
  // Olivine sand from an abrasion on the crater's lip, worked on arrival while Ginny is in the crater.
  { leg: 3, at: 0, kind: 'abrade', minutes: scienceMinutes, find: 'olivine-sand', onArrival: true },
  // Carbonate on the drive to the lake shore, so the find lands when the shore hill needs it.
  { leg: percyHolds['the-lakes-edge'].stop - 1, at: 0.78, kind: 'drill', minutes: scienceMinutes, find: 'shore-carbonate' },
  { leg: 4, at: 0.55, kind: 'proximity', minutes: scienceMinutes },
  { leg: 5, at: 0.5, kind: 'abrade', minutes: scienceMinutes, find: 'hematite' },
  { leg: 6, at: 0.45, kind: 'drill', minutes: scienceMinutes, find: 'opal' },
  // Sinter texture on the drive into the terrace, before that mission.
  { leg: percyHolds['the-hot-springs'].stop - 1, at: 0.72, kind: 'proximity', minutes: scienceMinutes, find: 'sinter-texture' },
  // At the hot springs (stop 8): a close look at the terrace while SuperCam zaps it; the microphone picks up the tone.
  { leg: percyHolds['the-tone'].stop, at: 0, kind: 'proximity', minutes: scienceMinutes, find: 'the-tone', onArrival: true },
  { leg: 8, at: 0.5, kind: 'abrade', minutes: scienceMinutes },
  // Tone toward the summit on the foothills drive, before The climb.
  { leg: percyHolds['the-climb'].stop - 1, at: 0.55, kind: 'drill', minutes: scienceMinutes, find: 'tone-summit' },
]

/**
 * Extra science stops taken only when Percy is ahead of the mission hold, so it
 * lingers instead of getting further ahead. No finds: those stay on the usual stops.
 */
export const roverExtraScienceStops: readonly RoverScienceDef[] = [
  { leg: 0, at: 0.22, kind: 'proximity', minutes: scienceMinutes },
  { leg: 0, at: 0.74, kind: 'abrade', minutes: scienceMinutes },
  { leg: 1, at: 0.32, kind: 'proximity', minutes: scienceMinutes },
  { leg: 2, at: 0.28, kind: 'drill', minutes: scienceMinutes },
  { leg: 3, at: 0.35, kind: 'abrade', minutes: scienceMinutes },
  { leg: 4, at: 0.3, kind: 'proximity', minutes: scienceMinutes },
  { leg: 5, at: 0.25, kind: 'drill', minutes: scienceMinutes },
  { leg: 6, at: 0.22, kind: 'abrade', minutes: scienceMinutes },
  { leg: 6, at: 0.7, kind: 'proximity', minutes: scienceMinutes },
  { leg: 7, at: 0.3, kind: 'abrade', minutes: scienceMinutes },
  { leg: 8, at: 0.25, kind: 'proximity', minutes: scienceMinutes },
  { leg: 9, at: 0.25, kind: 'abrade', minutes: scienceMinutes },
]

/**
 * The daily drive (docs/percy.md): like a real rover team's plan, Percy drives a
 * set distance each sol, then parks for the sol and goes on at the next drive
 * window. Metres count driving only; science stops are extra. Leaving a stop
 * starts a fresh plan, so a departure inside the window always rolls at once.
 * Mission pace is the main control; these limits are the night-and-sol backstop.
 */
export const roverDailyDrive = {
  /** Open ground, metres a sol. Above any open leg: Percy drives each one through in a sol. */
  open: 1500,
  /** Rough, scouted legs, metres a sol. The a'a leg (about 1.1 km) would fit in one, but at on-pace speed it takes two. */
  rough: 1000,
  /**
   * Percy finishes the leg instead of parking when what would be left after the
   * day's limit is under this share of the limit, so it never parks a stone's throw short.
   */
  finishSlack: 0.25,
} as const

export type RoverLegKind = 'open' | 'rough'

/** Rough legs, by leg index (leg 2 is stop 2 to stop 3): hills → crater rim, canyon mouth → canyon head, lava tube → foothills. */
export const roverRoughLegs = ['the-view-from-the-butte', 'a-way-up', 'through-the-lava'].map((id) => percyHolds[id].stop)

/**
 * Legs planned as a number of sols instead of metres a sol: the day's limit is the
 * leg's length over this. The canyon leg is 2.6 km, more than one drive window holds,
 * so it is two sols: Percy reaches the canyon head while Ginny flies the canyon.
 */
export const roverLegSols: Readonly<Record<number, number>> = { [percyHolds['a-way-up'].stop]: 2 }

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
 * north-north-west for the flats.
 */
export const padExit: readonly { x: number; z: number }[] = [{ x: -6, z: 5 }]

/** Stop 0 is the pad; then the route stops from docs/map.md. */
export const roverStops: readonly RoverStopDef[] = [
  // Percy sets off from the pad once the required pad missions are done (docs/missions.md).
  { name: 'Landing pad', at: null, departAfter: departures[0] ?? null },
  ...routeStops.map((stop, index) => ({
    name: areaName(index + 1),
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

const corridor = (a: { x: number; z: number }, b: { x: number; z: number }): RockKeepOut =>
  ({ kind: 'segment', ax: a.x, az: a.z, bx: b.x, bz: b.z, radius: roverTuning.corridorRadius, loose: true })

/** The ways across the inside of the sharper corners, where rounding takes Percy well off the straight line. */
function cornerCuts(): RockKeepOut[] {
  const line = { points: roverDriveLine, cumulative: lineCumulative(roverDriveLine) }
  const at = (s: number) => roundPoint(line, s, roverTuning.cornerReach)
  const step = 2
  return line.cumulative.slice(1, -1).flatMap((corner, i) => {
    const vertex = roverDriveLine[i + 1]
    const middle = at(corner)
    if (Math.hypot(middle.x - vertex.x, middle.z - vertex.z) < roverTuning.cornerCutFrom) return []
    return [-2, -1, 0, 1].map((k) => corridor(at(corner + k * step), at(corner + (k + 1) * step)))
  })
}

/** Rocks kept off the rover's driving line. Pebbles and cobbles may still lie under the wheels. */
export const routeKeepOuts: readonly RockKeepOut[] = [
  ...roverDriveLine.slice(1).map((b, index) => corridor(roverDriveLine[index], b)),
  ...cornerCuts(),
]

/** Percy's arm in the scene: how fast its joints turn and where it works. */
export const roverArmTuning = {
  /** Joint speed while doing science, rad/s: slow and deliberate. */
  scienceSpeed: 0.35,
  /**
   * Slowest joint speed on the way to a job and home, rad/s. Only science is slower than
   * this; jobs on Ginny move at their own, faster speed.
   */
  foldSpeed: 0.7,
  /** Joint speed while cleaning Ginny or collecting her sample, rad/s, so the whole job takes seconds. */
  cleanSpeed: 2.2,
  /** Joints slow down over their last this-many radians, so moves settle rather than stop dead. */
  easeAngle: 0.25,
  /** The same at both ends of a planned move, for its busiest joint, radians. */
  moveEaseAngle: 0.5,
  /**
   * How far the shoulder turn, shoulder lift, elbow and wrist may go from the stow, radians.
   * Minus lifts the arm at the shoulder. Plus opens the elbow, lifting the turret up off the
   * shoulder it is stowed on; the other way would drag it down through the shoulder.
   */
  limits: [[-3.4, 3.4], [-3.3, 0.5], [-0.1, 5.6], [-3.4, 3.4]] as readonly (readonly [number, number])[],
  /**
   * Where the arm waits while a science stop is set aside for Ginny: the tool over the
   * ground in front, in the rover's frame (x right, y up from the wheels' contact, z back).
   */
  ready: { x: -0.45, y: 0.85, z: -2.3 },
  /**
   * A solve keeps last frame's elbow bend unless the other bend clips this much less
   * (summed penetration, metres): swapping bends mid-move swings the whole arm.
   */
  keepBendSlack: 0.03,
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
  /** Ginny's sample box: height above her feet, and how far out from her middle on Percy's side, metres. */
  sampleBoxHeight: 0.2,
  sampleBoxOut: 0.1,
  /** The air jet aims at the panel from this far off when the arm can reach. */
  jetStandoff: 0.45,
  /** Joint speed while fitting an upgrade, rad/s: brisk between spots. */
  installSpeed: 4.2,
  /** Capsule radii for keeping the arm out of itself, the mast, the head and the pad, metres. */
  clearance: {
    shoulder: 0.1,
    upper: 0.09,
    forearm: 0.08,
    turret: 0.16,
    mast: 0.12,
    head: 0.26,
    padPad: 0.06,
  },
  /**
   * More a planned move (game/armPath.ts) keeps clear of, in metres: the mast from the deck
   * up, the space its head sweeps as it turns, measured from the pan joint, and Ginny on
   * the pad, measured from her feet (her body, then her rotors). The turret counts at its
   * full size, since there is room on the way.
   */
  moveClearance: {
    turret: 0.3,
    mastFoot: 1.15,
    head: { radius: 0.36, below: 0.07, above: 0.48 },
    craft: [
      { from: 0.05, to: 0.3, radius: 0.14 },
      { from: 0.3, to: 0.52, radius: 0.62 },
    ],
  },
  /** Body volumes in the rover's frame. The front is left out, so science can still reach the ground ahead. */
  bodyBoxes: [
    { min: { x: -0.74, y: 0.72, z: -0.42 }, max: { x: 0.74, y: 1.5, z: 1.16 } },
    { min: { x: -0.54, y: 0.78, z: 0.82 }, max: { x: 0.54, y: 1.62, z: 1.72 } },
  ],
  /** That front, for planned moves only: the nose of the body up to the deck, and what stands on its front edge. */
  frontBoxes: [
    { min: { x: -0.77, y: 0.7, z: -0.88 }, max: { x: 0.77, y: 1.22, z: -0.42 } },
    { min: { x: -0.3, y: 1.12, z: -1.12 }, max: { x: 0.34, y: 1.45, z: -0.72 } },
  ],
  /**
   * How much of its full length the arm uses, and for work on Ginny on the pad: bent, the
   * elbow stands over the shoulder instead of leaning back across the deck's front edge.
   * The gripper, welder and air jet make up the difference.
   */
  reach: 0.97,
  padReach: 0.88,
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
   * back and forth. Opening the workshop skips it.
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
 * Ginny's landing pad on Percy's rear deck: a thin round pad that folds away when she
 * is far off and fans out as she comes back (src/game/padDeploy.ts). Stowed, a short
 * arm and a tube of about the same length lie stacked on the deck, joined at the far
 * end and centred on the same line. Both rotate up to vertical, the tube hanging
 * along the arm from that joint; the tube swings up level; then a turntable spins
 * the arm once round and the tube sweeps a full circle, fanning the pad out behind
 * it (ribs and very thin cloth).
 * She lands on it, rides on it while Percy drives, and uses Percy only from it
 * (charge, hand-over, workshop, cleaning, the save). The model is
 * public/models/deck_pad.glb from scripts/generate-pad.py; its sizes match these.
 * Rover frame (x right, y up from the wheels' contact, z back), metres. Her feet span
 * 0.58 m and her rotors 1.2 m; the mast head is about 1.1 m from the pad's centre.
 */
export const roverPadTuning = {
  /**
   * On: Percy's charge, hand-over, workshop, cleaning and save need Ginny on the pad.
   * Off restores the old rule: landed on the ground within campaignTuning.armRadius.
   */
  useFromPad: true,
  /**
   * Centre of the pad's top: the joint at the top of the arm. The tallest antenna under
   * it (UHF) reaches 1.85 m. Set back and a little left, so her rotors (0.6 m) keep
   * about half a metre from the mast head, and the pad's edge 18 cm however the head turns; the folded arm misses the bump on the deck
   * at x 0, and the folded tube ends short of the RTG (z 0.93).
   */
  x: -0.08,
  y: 1.9,
  z: 0.65,
  /** The open pad's radius: the cloth's plus a little. Room for her 0.58 m feet with a good margin. */
  radius: 0.99,
  /** The collision disc under the pad's top reaches down to here, clear of the RTG (1.62 m). */
  baseY: 1.66,
  /** Counts as on the pad: feet within this far past its edge, origin within this height of its top. */
  edgeMargin: 0.1,
  heightBelow: 0.08,
  heightAbove: 0.12,
  /**
   * Over the pad for the deploy: within its radius and this high above its top. Ginny
   * there (a restart lifts her 0.25 m over it) has it open at once.
   */
  overHeight: 0.5,
  /**
   * Deck top under the arm's turntable (perseverance.glb: 1.134 m), and the arm's hinge
   * axle above it: high enough that the arm and tube lying flat clear the rocker
   * differential bar across the deck (1.2 m at z 0.1 to 0.2).
   */
  deckY: 1.134,
  hingeHeight: 0.096,
  /** Hinge axle to the joint at the top: the pad's height less the axle's. */
  armLength: 0.67,
  /** The tube, from the joint to its cap. No longer, or it would fold into the RTG. */
  tubeLength: 0.93,
  /** The cloth and its ribs reach this far: the dark rim runs past the tube's cap. */
  clothRadius: 0.98,
  /** The tube is centred on the arm and the pad hub. */
  tubeOffset: 0,
  /**
   * While the tube is not yet level, it sits this far off the arm in the fold plane
   * so the centred tube does not pass through the arm. Open, the offset is zero.
   */
  tubeClearance: 0.042,
  /** Fan ribs fixed in the cloth, the first at the seam behind the arm; the tube is the leading edge. */
  ribs: 12,
  /** Ribs with a light at the tip: green while the pad is open and Ginny is still in the air, dark once she has landed. */
  lightRibs: [2, 5, 8, 11],
  lightOn: '#3dff7f',
  lightOff: '#18241c',
  /** The cloth: beta-cloth white, an orange target ring and a dark rim, by radius as a share of the pad's. */
  clothColour: '#e4e1da',
  ringColour: '#d0611c',
  rimColour: '#3a3836',
  ring: { from: 0.52, to: 0.58 },
  rim: 0.95,
  /** Each panel of cloth dips this much along its middle, metres: the pleats. */
  pleatDepth: 0.005,
} as const

/** Percy's speed as Ginny takes it with her off the pad (physics.ts carry). */
export const padRideTuning = {
  /** Evens out the bumps of the drive, seconds. */
  velocitySmoothing: 0.2,
  /** Not moved for this long, seconds: it has stopped. */
  stoppedAfter: 0.25,
  /** Further than this in one move, metres, is a sleep or a restart, not driving. */
  jumpMetres: 0.5,
} as const

/**
 * The pad's deploy: open while Ginny is within deployRadius of it (3D distance,
 * altitude included), folded away once she is past stowRadius (between the two it
 * keeps doing what it was doing), and open at once whenever she is over it. She can
 * only land on it fully open. Real seconds.
 */
export const padDeployTuning = {
  deployRadius: 10,
  stowRadius: 20,
  /** Percy keeps driving after takeoff until she has gone this far, metres, 3D. */
  holdLeaveRadius: 10,
  /** After leaving, Percy starts stopping once she comes back within this many metres. */
  holdReturnRadius: 8,
  /**
   * Turned back before holdLeaveRadius: having gone at least this far, metres, she counts as
   * returning once she is back within `turnBackShare` of the farthest she went. She must also have
   * flown this far, 3D, from where her feet last touched.
   */
  turnBackRadius: 4,
  turnBackShare: 0.5,
  /** A touch on the pad that lifts off again: Percy waits until she is this far clear, metres. */
  bounceRadius: 1,
  deploySeconds: 3.6,
  stowSeconds: 3,
  /** Shares of the move: arm and tube rise to vertical, the tube swings up level, then the fan. */
  riseShare: 0.28,
  swingShare: 0.17,
} as const

/**
 * Percy's pad charger: a small pin that rises from the well in the middle of the
 * open pad, then leans and telescopes to the socket on Ginny's belly. She does
 * not always land on the pad's centre, so the pin has to reach anywhere her
 * feet still count as on it (radius + edgeMargin). Separate from the robotic
 * arm (which fits upgrades, cleans the panel and takes samples). Power flows once
 * it is in, over campaignTuning.chargeLinkSeconds.
 */
export const roverChargeArmTuning = {
  /** Pin radius and the well it rises from, matching scripts/generate-pad.py. */
  pinRadius: 0.011,
  wellRadius: 0.028,
  /** Authored pin length in the GLB, metres; the game scales it to the reach. */
  pinModel: 0.12,
  /** Retracted pin length, metres, sitting in the well. */
  pinStowed: 0.018,
  plugLength: 0.016,
  plugRadius: 0.016,
  plugColour: '#c9a24a',
  /** Ginny's belly socket, metres above her feet. The body's underside is about 0.128 m. */
  portHeight: 0.12,
  /** Share of the link time spent rising out of the well; the rest leans and seats the plug. */
  riseShare: 0.45,
  /** Seconds to drop back into the well once unplugged. */
  retractSeconds: 1.1,
  /**
   * Power pulses running up the pin while Percy charges her: count, and speed in
   * metres a second at the stock charge; faster and brighter with the Charge converter.
   */
  pulseCount: 3,
  pulseSpeed: 0.18,
  pulseRadius: 0.014,
  pulseColour: '#8ff0ff',
  /** Glow round the plug while power flows, metres, and how fast it throbs (Hz at the stock charge). */
  glowRadius: 0.028,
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
  /**
   * Put away, as the real one does when it sleeps: the head points straight down, radians from level, and the arm
   * folds. In a storm, and at night from this long after the day's driving ends to this long before it begins, hours.
   */
  rest: { tilt: Math.PI / 2, eveningHours: 0.35, morningHours: 0.05 },
  /** Idle glances: seconds between them, and where on the ground they land (metres, and radians off the nose). */
  glanceSeconds: { min: 3.5, max: 9 },
  glanceDistance: { min: 4, max: 18 },
  glanceBearing: 1.6,
  /** Now and then it looks well behind instead. */
  lookBackChance: 0.15,
  /** Parked, some looks round are a panorama instead: this many frames, `step` radians apart, `hold` seconds each. */
  panorama: { chance: 0.3, frames: 5, step: 0.32, hold: 2 },
  /** The head's motors gather speed and brake at this rate, rad/s²: it has weight. */
  accel: 3.2,
  /**
   * Ginny coming or going within eventRange metres is worth a proper look even while Percy
   * drives or works: this long after she lifts off, and for as long as she closes in faster
   * than closingSpeed, m/s, plus landingSeconds.
   */
  attention: { eventRange: 28, liftoffSeconds: 6, landingSeconds: 2.5, closingSpeed: 0.4 },
  /** At a rock: seconds watching the tool, then a grid of pictures round it, metres from the work spot (x right, z back). */
  mosaic: {
    watchSeconds: 11,
    frameSeconds: 1.9,
    frames: [
      { x: -0.9, z: 0 },
      { x: 0, z: -0.1 },
      { x: 0.9, z: 0 },
      { x: 1.4, z: -1.6 },
      { x: 0, z: -1.8 },
      { x: -1.4, z: -1.6 },
    ],
  },
  /** Once it has Ginny's sample, or is done working on her, the head dips to her, radians and seconds. */
  nod: { angle: 0.15, seconds: 1.5 },
} as const

/** Percy when Ginny is back from the vent (src/game/joy.ts): nods, a wiggle of the head and a bounce on the springs. */
export const joyTuning = {
  seconds: 7,
  /** Metres: how near Ginny comes for it to start, and how far Ginny must go before it can happen again. */
  greetWithin: 45,
  missedFrom: 160,
  /** From then on the head follows Ginny from this far off, metres. */
  watchRange: 300,
  /** Radians, and seconds to one nod. */
  nod: 0.34,
  shake: 0.3,
  rock: 0.026,
  beat: 0.92,
  /** Seconds into it that Percy chirps. */
  chirps: [0.1, 1, 1.9, 3.7, 4.6, 6.2],
} as const

/**
 * The tool's rounds at a science stop (src/game/scienceMotion.ts), in metres and real
 * seconds. The drill stands on its two prongs, and the bit is fed out between them;
 * `round` is shared by coring and abrading, `depth` is how far into the rock.
 */
export const roverScienceMotion = {
  round: { clear: 0.07, lower: 2.4, spinUp: 1.4, raise: 2.4, puffSeconds: 1.4, rest: 2.4 },
  drill: { workSeconds: 18, depth: 0.05, grit: 0.55 },
  abrade: { workSeconds: 13, depth: 0.006, grit: 1 },
  /** How far the bit sits behind the prongs' tips when drawn in. */
  bitBack: 0.095,
  /** The shake of the cut through the turret, metres and rad/s. */
  shake: 0.0012,
  shakeRate: 58,
  /** The bit's top speed, rad/s: slow enough to see it turn. */
  bitSpeed: 15,
  spindle: { radius: 0.011, length: 0.17 },
  /** WATSON's distance from the rock: it comes in from far to near as it focuses at each spot. */
  closeUp: { near: 0.05, far: 0.13, focusSeconds: 5, spotSeconds: roverArmTuning.proximitySeconds },
} as const

/** Percy's high-gain antenna: how far its mount turns either way, radians, how often it steps after Earth, seconds, and its motor. */
export const roverAntennaTuning = { limit: 0.35, everySeconds: 5, speed: 0.12, accel: 0.25 } as const

/**
 * Percy's running gear (src/scene/roverChassis.ts): the rocker-bogie, the steering forks
 * and the wheels, as measured from perseverance.glb in its own frame (x left, y up from
 * the wheels' contact, z toward the nose), metres.
 */
export const roverChassisTuning = {
  shape: {
    rocker: { y: 0.9, z: 0.21 },
    bogie: { y: 0.665, z: -0.54 },
    hubY: 0.264,
    front: 1.095,
    middle: -0.09,
    rear: -1.165,
  },
  /** The differential bar turns about the middle of the deck; its ends are joined by rods to levers on the rockers. */
  bar: { z: -0.14, halfWidth: 0.64, leverHeight: 0.26 },
  /** Corner wheels steer with motors: top speed, rad/s, and how fast they get to it, rad/s². */
  steerSpeed: 0.7,
  steerAccel: 1.8,
  /**
   * The body's weight as it sets off and stops: it leans back, or dips its nose, and
   * settles. `lean` is the kick, rad/s per m/s of change; the swing is `rate`, rad/s, and
   * `damping` a share of critical. With Ginny on the pad it leans `aboard` times as much.
   * The mast sways `mast` times the lean on top.
   */
  lean: { kick: 0.13, rate: 6.5, damping: 0.32, aboard: 0.3, mast: 1.4, smooth: 9 },
  /**
   * Stuck on the ramp (RoverState.stuck): now and then Percy tries to drive out. The
   * front-left wheel, dug in, slips `slipSpeed`, m/s at the tread, the others `othersShare` of it.
   * Real seconds and metres. Only in drive hours, and only seen from within `seenWithin`.
   */
  stuck: { every: 6, on: 2.6, ramp: 0.7, slipSpeed: 0.9, othersShare: 0.12, sink: 0.07, heave: 0.01, seenWithin: 90 },
  /** Puffs a second off each driving wheel at cruise, and off the slipping one. */
  dust: { driving: 2.2, slipping: 42, seenWithin: 45 },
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

/**
 * Fitting an upgrade on Ginny. The arm holds its turret `standoff` from where the gripper
 * will hold the part, on the side she turns to Percy (src/game/installWork.ts). The gripper
 * slides out with the part and puts it on; then the welder comes in from its own side and
 * joins the edge nearest it, moving on every stepSeconds. The torch draws back first, then
 * the fingers open and the gripper follows. Shares are of the install's progress.
 */
export const installTuning = {
  stepSeconds: 0.7,
  /** Share of each step the welder takes to move to its spot, with no arc. */
  moveShare: 0.3,
  standoff: 0.46,
  /** The part leaves the gripper's fingers for its place from this share, and is there, full size, by `seated`. */
  showFrom: 0.13,
  seated: 0.28,
  /** The welder is out between these shares. */
  weldFrom: 0.2,
  weldTo: 0.77,
  /** From this share the part is on: the gripper lets go and draws back. */
  fitFrom: 0.8,
  /** The fitting starts once the tool is this near its spot, metres, or as near as it will get. */
  reachDistance: 0.25,
  /** Parts longer than this, metres, are carried smaller and open out on the way to their place. */
  carrySize: 0.15,
  /** Metres the gripper hangs back from its hold until the part goes on, and how quickly it moves from hold to hold, 1/s. */
  hangBack: 0.05,
  holdGlide: 7.5,
  /** The torch only strikes with the gripper this near its hold, metres. */
  weldNear: 0.015,
  /** The torch's round, metres from the gripper: out to the torch's own side, up, and ahead onto Ginny. */
  spots: [
    { side: 0.06, up: 0.022, ahead: 0.012 },
    { side: 0.066, up: -0.022, ahead: 0.012 },
    { side: 0.07, up: 0.004, ahead: 0.01 },
  ],
  /** On top of the panel the torch leans in from above: its share of up to sideways. */
  topLean: 1.1,
  /** Where the gripper works on Ginny, metres in her frame. */
  work: {
    /** Her body: half its width, how far off it the part is held, the heights it is held between, and how squarely a wall must face Percy to be worked on (1 is dead on). */
    wall: { half: 0.08, facing: 0.8, clear: 0.035, bottom: 0.15, middle: 0.2, top: 0.25 },
    panelReach: 0.05,
    panelHeight: 0.525,
    /** On the mast between the rotors. */
    hubReach: 0.075,
    hubHeight: 0.37,
    /** Along a leg from its hip, which is this share of the way out to the foot and this high. */
    leg: { along: 0.5, hipShare: 0.3, hipHeight: 0.26 },
    /** At this share of the install the arm goes on to the second leg, as the torch leaves a spot. */
    legSwitch: 0.4625,
    /** How far a part swings clear of the belly or the panel, and of a corner of the body, on its way. */
    lift: 0.03,
    corner: 0.05,
  },
  /** Sparks per second while the tool is on the spot, and how they fly. */
  sparks: { rate: 110, speed: 1.8, life: 0.45, size: 0.014 },
  sparkColour: { r: 1, g: 0.92, b: 0.75 },
  /** How bright the arc's flicker is. */
  weldLight: 1.6,
} as const

export type InstallArea = 'body' | 'panel' | 'legs' | 'rotors'

/** Which part of Ginny the arm works on for each kind of upgrade. */
export const installAreas: Record<UpgradePart, InstallArea> = {
  battery: 'body',
  antenna: 'panel',
  solar: 'panel',
  chargeLink: 'body',
  boost: 'body',
  gyro: 'panel',
  rotors: 'rotors',
  legs: 'legs',
  camera: 'body',
  spectrometer: 'body',
  scoop: 'body',
  radar: 'body',
  winch: 'body',
  flashlight: 'body',
  scanner: 'body',
  sampleBox: 'body',
  fairing: 'body',
}

/**
 * Cleaning Ginny's panel, in seconds: unfold and reach (as long as it takes, up to
 * reachTimeout), then the puff from blowStart to blowEnd, then let go. The fold back follows.
 */
export const cleanTiming = {
  blowStart: 3.2,
  blowEnd: 6,
  done: 6.4,
  /** Real seconds the reach may take before the puff starts from wherever the tool is. */
  reachTimeout: 10,
  /** The tool counts as at Ginny within this many metres, or once the arm has stopped moving. */
  reachDistance: 0.6,
} as const

/**
 * The welding torch on the arm's turret (src/scene/welder.ts), on a bracket well to one side
 * of the gripper: a boom that runs out beside it, and a head that bends in to the part from
 * the side, so the two never share a line. Metres and real seconds.
 */
export const welderTuning = {
  /** How far to the side of the turret's middle it is mounted. */
  offset: 0.24,
  rodRadius: 0.009,
  /** The bend, from the weld: this far out to the torch's side, and this far back. */
  elbow: { side: 0.13, back: 0.12 },
  /** How far the tip stands proud of the turret when drawn in. */
  proud: 0.05,
  extendSeconds: 0.8,
  /** The farthest the bend slides out, and how far off the part the tip holds. */
  maxReach: 1.3,
  standoff: 0.006,
  /** How quickly it moves from spot to spot, 1/s. */
  glide: 9,
} as const

/**
 * The sample gripper on the arm's turret (src/scene/gripper.ts). While an upgrade is
 * fitted it holds the part instead (installTuning). For a sample, the arm holds the
 * turret `standoff` from Ginny's sample box; then a rod slides out, two fingers close on
 * the sample tube, and the rod draws back with it. Only then is the sample Percy's
 * (src/game/collect.ts). Real seconds from when the arm is in place, and metres.
 */
export const gripperTuning = {
  extendSeconds: 0.9,
  gripSeconds: 0.45,
  retractSeconds: 1.1,
  /** Real seconds the arm may take to get in place before the rod goes out from wherever it is. */
  reachTimeout: 12,
  /** The arm counts as in place with the turret this near its spot, or once it has stopped moving. */
  reachDistance: 0.12,
  standoff: 0.5,
  /** The farthest the fingertips slide out from the turret's middle. */
  maxReach: 1.35,
  /** How far the fingertips stand proud of the turret when drawn in. */
  proud: 0.07,
  /** Widest the rod swings off the turret's own aim to find the box, radians. */
  maxSwing: 1.5,
  rodRadius: 0.013,
  fingerLength: 0.075,
  /** Finger angle open and closed on the tube, radians. */
  openAngle: 0.62,
  closedAngle: 0.1,
  tubeRadius: 0.019,
  tubeLength: 0.13,
} as const
