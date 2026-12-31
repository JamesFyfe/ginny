import type { SiteId } from './sites.ts'

/**
 * The tone (docs/story.md "The tone"): the faint repeating signal on Ginny's radio once
 * Percy has found it. It comes from two places that add up: the lava tube, which rings
 * like a bottle, and the vent of the volcano that drained into it. `strength` is the level
 * right there and `reach` the metres at which it is gone. The meter on the HUD shows it silently
 * all that way. It is only heard aloud near a source: in full within `aloud.full` metres, gone by
 * `aloud.gone`. A listening stop of the mission plays it too.
 */
export const toneTuning = {
  /** The find that starts it (finds.json). Nothing is heard before. */
  find: 'the-tone',
  sources: [
    { site: 'the-choke', strength: 0.7, reach: 1250, falloff: 1, aloud: { full: 60, gone: 260 } },
    { site: 'summit-vent', strength: 1, reach: 3600, falloff: 1.5, aloud: { full: 200, gone: 450 } },
  ] satisfies readonly { site: SiteId; strength: number; reach: number; falloff: number; aloud: { full: number; gone: number } }[],
  /** Signal the rotors drown out at full speed, so in flight only the tube and the summit get through. */
  rotorNoise: 0.45,
  /** Share left with the view turned straight away from it, and how sharply it peaks ahead. */
  behind: 0.35,
  focus: 1.6,
  /** Strength at which it is all static, and at which it is a clean tone. */
  staticAt: 0.1,
  cleanAt: 0.72,
  /** Weaker than this it is not there at all. */
  floor: 0.03,
  /** Seconds from one pulse to the next. The ending keeps the same beat (src/scene/endingSound.ts). */
  period: 1.6,
  /** Real seconds Ginny listens, rotors stopped, at a stop of the mission. */
  listenSeconds: 8,
} as const
