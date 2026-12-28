/** When Earth can be seen in the evening sky, from the clock alone. The mission round it is in earthMission.ts. */
import { earthPhotoTuning } from '../config/earthPhoto.ts'
import { planets } from '../config/skyBodies.ts'
import { timeTuning } from '../config/time.ts'
import { planetAt } from './skyBodies.ts'
import { sunAt } from './time.ts'
import type { Vec3 } from './vec.ts'

const rad = Math.PI / 180
const earth = planets.find((def) => def.id === 'earth')!
const sunLow = -earthPhotoTuning.sunBelow * rad
const lowest = Math.sin(earthPhotoTuning.lowest * rad)
const { solSeconds } = timeTuning

/** Unit vector to Earth. */
export function earthDirection(absSeconds: number): Vec3 {
  return planetAt(earth, absSeconds, timeTuning).direction
}

/** Dark enough to see Earth, and Earth clear of the dust near the ground. Hills are not counted. */
export function earthUp(absSeconds: number): boolean {
  return sunAt(absSeconds, timeTuning).elevation <= sunLow && earthDirection(absSeconds).y >= lowest
}

/** One evening's sight of Earth, absSeconds. */
export type EarthEvening = { start: number; end: number }

const step = 60

function findEvening(sol: number): EarthEvening | null {
  const midnight = (sol + 1) * solSeconds
  let start = midnight - solSeconds / 2
  while (start < midnight && !earthUp(start)) start += step
  if (start >= midnight) return null
  let end = start
  while (end < midnight && earthUp(end)) end += step
  return { start, end }
}

/** Evenings already worked out, by sol: the clock asks for the same one every frame. */
const known = new Map<number, EarthEvening | null>()

/** The first evening not over at `absSeconds`: tonight's or tomorrow's. Null should Earth ever leave the evening sky. */
export function nextEarthEvening(absSeconds: number): EarthEvening | null {
  const today = Math.floor(absSeconds / solSeconds)
  for (const sol of [today, today + 1]) {
    let evening = known.get(sol)
    if (evening === undefined) {
      evening = findEvening(sol)
      known.set(sol, evening)
    }
    if (evening && evening.end > absSeconds) return evening
  }
  return null
}
