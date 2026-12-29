/**
 * Urgent events (docs/missions.md, "Urgent missions"): fixed points on Percy's legs
 * where something happens that opens an urgent mission through a find. Percy only
 * drives inside the daytime drive window, so they always fire by day.
 */

export type UrgentEventDef = {
  /** The find it makes (src/content/finds.json id). The mission it opens, usually urgent, lists it in `finds`. */
  find: string
  /** Leg index: 0 is the pad to stop 1, 1 is stop 1 to stop 2, and so on. */
  leg: number
  /** Where on the leg: the point of the leg nearest this site (src/config/sites.ts) … */
  site?: string
  /** … or this fraction of the way along it. */
  at?: number
  /**
   * A rescue: Percy stops there (RoverState.stuck) until every rescue mission the find
   * opens is complete. Without it Percy drives on (a fleeting event).
   */
  stuck?: boolean
}

export const urgentEvents: readonly UrgentEventDef[] = [
  // Percy stops short of the butte (Scout Percy's path holds it there, at 'butte-east'). The
  // mission opens on this find, so Percy is always parked at the split while it is active.
  { find: 'route-split', leg: 1, site: 'butte-east' },
  // A wheel sinks into the loose talus half way up the ramp.
  { find: 'stuck-stair', leg: 6, site: 'stair-2', stuck: true },
  // Crossing the open plain from the crater rim to the shore, a big dust devil forms near Percy.
  { find: 'dust-devil', leg: 3, at: 0.7 },
]

/**
 * Urgent events that follow the weather or the sky instead of a place on the drive
 * (docs/missions.md). `minStop`: not before Percy has reached this stop.
 */
export type ConditionEventDef = {
  find: string
  when: 'storm-passed' | 'phobos-crossing' | 'meteorite' | 'earth-evening'
  minStop: number
  /** A rescue: Percy stops where it is until every rescue mission the find opens is complete. */
  stuck?: boolean
}

export const conditionEvents: readonly ConditionEventDef[] = [
  // The first storm to blow over Percy leaves dust on its cameras (campaign.ts dustCameras).
  { find: 'dusty-cameras', when: 'storm-passed', minStop: 2, stuck: true },
  // Earth is up after sunset (src/game/earthMission.ts).
  { find: 'earth-photo', when: 'earth-evening', minStop: 2 },
  // Phobos crosses the sun some minutes from now (src/game/phobosMission.ts).
  { find: 'phobos-sun', when: 'phobos-crossing', minStop: 8 },
  // A small meteorite lands near Percy one night (src/game/meteorite.ts).
  { find: 'meteorite', when: 'meteorite', minStop: 10 },
]

/**
 * The dust devil: a column of spinning dust that drifts across Percy's track. It
 * lives as long as its mission (the mission's lifeSols, from when the mission opened),
 * then breaks up. Strong wind near it; the column throws out a Ginny who flies into it.
 */
export const dustDevilTuning = {
  /** The mission whose clock it follows (src/content/missions.json). */
  mission: 'dust-devil',
  /** The find that opens it, which marks where on Percy's route it forms (urgentEvents). */
  find: 'dust-devil',
  /**
   * Where it forms and where it breaks up, in Percy's frame at the event point (metres
   * ahead along the leg, metres to its left). It crosses the track behind Percy, so
   * Percy drives away from it.
   */
  from: { ahead: -70, left: 190 },
  to: { ahead: -105, left: -300 },
  /**
   * How it wanders on the way: slow, middling and quick turns on top of each other, each up to `by`
   * radians off its course and `metres` apart, so no bend is like the last. `seed` picks the path:
   * this one keeps to open ground, between the crater's rim and the hills.
   */
  wander: { seed: 265, turns: [{ by: 1.44, metres: 120 }, { by: 0.94, metres: 47 }, { by: 0.44, metres: 17 }] },
  /** The dark track it leaves (src/scene/trackNodes.ts): how wide, m, and how strong, as for dustDevilTracks (sites.ts). */
  track: { width: 4.4, strength: 0.6 },
  /** Radius of the column at its foot, m. */
  coreRadius: 7,
  /** Height of the column, m. */
  height: 260,
  /** Radius of the column's top, m: it flares out as it rises. */
  topRadius: 22,
  /**
   * How far its top leans ahead of its foot, m, and how much of that is a curve: 0 leans evenly,
   * 1 stands upright at the foot and the top and lies over hardest half way up.
   */
  lean: 185,
  bend: 1,
  /** How it snakes: metres at the top, metres of height to a bend, and how fast the bends climb. */
  sway: { metres: 9, length: 30, pace: 0.5 },
  /** Peak swirl at the core's edge, m/s. Falls off as (core / r)^falloff outside it. */
  swirl: 24,
  falloff: 1.2,
  /**
   * The breeze's push (windTuning.push) is gentle; near the devil it shoves this many
   * times harder, so it is felt and has to be flown against.
   */
  pushScale: 4,
  /** Share of the swirl that blows inward, drawing things toward the core. */
  inflow: 0.35,
  /** Past this many metres from the core it adds nothing. */
  reach: 120,
  /**
   * Flying into the column throws Ginny out: how fast over the ground and upward, m/s (flat out she
   * does about 19), the share of it straight out rather than round with the swirl, and how fast it
   * spins her, rad/s. Not above `top` of its height, where the dust has thinned out, or below
   * `minStrength`, while it builds up or breaks up.
   */
  throw: { speed: 75, up: 17, outward: 0.6, spin: 14, top: 0.75, minStrength: 0.3 },
  /** Share of its life spent building up at the start and breaking up at the end. */
  fadeShare: 0.06,
  /** What a picture of it frames: the part of the column nearest where the camera points, between these heights, m, and this big across. */
  subjectHeight: 25,
  subjectTop: 150,
  size: 20,
} as const

/** How the dust devil looks (src/scene/dustDevilColumn.ts). Colours are sRGB. */
export const dustDevilLook = {
  /** Sunlit dust, dust in its own shade, and the thick red dust at its foot. */
  lit: '#e0b386',
  shade: '#8a5c3d',
  foot: '#b9764a',
  /** How thick the dust is at the foot of the column, per metre. It thins as the column widens. */
  thick: 0.3,
  /** How fast it turns, radians a second: at the foot, and high up where it is wide. */
  spin: { low: 2.5, high: 0.75 },
  /** How fast the dust climbs, m/s. */
  climb: { low: 5, high: 7 },
  /** The billows' size, m, at the foot and high up. */
  billows: { low: 19, high: 58 },
  /** Turns the billows into slanted bands, radians per metre of height. */
  twist: 0.035,
  /** The cloud of dust round its foot: how far out and how high it reaches, m, and how thick it is. */
  skirt: { radius: 30, height: 5, thick: 0.13 },
  /** Metres between looks through it: a share of the column's radius there, and the most in the cloud round its foot. */
  step: 0.16,
  skirtStep: 2.2,
  /** The most of the sunlight its shadow takes from the ground. */
  shadow: 0.5,
} as const
