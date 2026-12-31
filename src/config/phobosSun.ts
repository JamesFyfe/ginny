/**
 * Phobos crossing the sun (docs/missions.md, "Phobos crosses the sun"): which crossings the
 * mission is offered for, how long before, and how the clock slows so that one can be filmed.
 * The moon's path itself is in skyBodies.ts.
 */
import { timeTuning } from './time.ts'

/** Real seconds at the normal clock, as game seconds. */
const realSecond = timeTuning.clockRate

export const phobosSunTuning = {
  /** The mission it opens (src/content/missions.json). */
  mission: 'phobos-crosses-the-sun',
  /** The find that opens it (src/content/finds.json). */
  find: 'phobos-sun',
  /** The sun at least this high, radians: clear of the dust near the horizon and of most hills. */
  minElevation: (15 * Math.PI) / 180,
  /** Phobos's middle passes within this share of the sun's radius from the sun's middle. */
  maxMiss: 0.75,
  /**
   * Phobos is on the disc once this share of its own radius is over the edge. The clip counts
   * from there, so a nibble at the rim is not a crossing yet.
   */
  onDisc: 0.4,
  /** Phobos's outline as seen from below, as a share of its long axis, which points at Mars. */
  outline: 0.78,
  /**
   * The mission opens this long before the crossing at most, and not later than the least. Game
   * seconds. Crossings come round midday, so eight minutes reaches back to the morning, when
   * Ginny wakes between missions.
   */
  lead: 480 * realSecond,
  minLead: 75 * realSecond,
  /** Any sleep ends this long before it, game seconds: time to look up and find the sun. */
  wakeLead: 20 * realSecond,
  /** The clock while Phobos crosses, game seconds per real second. A crossing then takes about 20 s. */
  slowRate: 5,
  /** The clock starts to ease down this long before Phobos touches the sun, and up this long after, game seconds. */
  slowBefore: 60,
  slowAfter: 15,
  /** Real seconds the clock takes to ease all the way down or up. */
  easeSeconds: 2,
  /** How far ahead a crossing is looked for, sols. */
  searchSols: 40,
  /** The line to the sun is checked for hills this far out, metres on the ground, in steps that grow by this share. */
  sightMetres: 4000,
  sightStepShare: 0.1,
  /** Nothing on the map stands higher than this, metres: past it the line is clear. */
  sightCeiling: 1150,
} as const
