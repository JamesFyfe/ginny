/**
 * The photo of Earth in the evening sky (docs/missions.md, "A picture of home"): when the
 * mission turns up and when Earth counts as up. Earth's own path is in skyBodies.ts.
 */
import { timeTuning } from './time.ts'

/** Real seconds at the normal clock, as game seconds. */
const realSecond = timeTuning.clockRate

export const earthPhotoTuning = {
  /** The mission it opens (src/content/missions.json). */
  mission: 'earth-photo',
  /** The find that opens it (src/content/finds.json). */
  find: 'earth-photo',
  /** Not before this mission is done. */
  after: 'butte-lookout',
  /** Earth shows once the sun is this far below the horizon, degrees, about 18:35: a blue dusk with the first stars. */
  sunBelow: 5,
  /** Lower than this, degrees, Earth is lost in the dust near the ground, about 19:55. */
  lowest: 5,
  /**
   * The mission opens this long before Earth shows, game seconds: about 17:00, late enough that
   * a day's work is not slept away for it. Not with less than `minLeft` of Earth's time to go.
   */
  lead: 190 * realSecond,
  minLeft: 60 * realSecond,
} as const
