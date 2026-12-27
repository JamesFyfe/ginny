/**
 * Meteors: grains of rock burning up high in the air. Like the gusts they are a pure function
 * of the campaign clock, so a reload lands on the same one. They come by day too, when the sky
 * is too bright to show them.
 */
import { meteorTuning } from '../config/meteors.ts'
import { timeTuning } from '../config/time.ts'
import { hash2 } from './noise.ts'
import { startSeconds } from './time.ts'
import type { Vec3 } from './vec.ts'

type Tuning = typeof meteorTuning

export type Meteor = {
  /** Where in the sky it lights up and where it goes out: directions from the ground. East is +X, north is -Z. */
  from: Vec3
  to: Vec3
  /** Real seconds since it lit up. Past `seconds` it has gone out, and only its trail is left. */
  age: number
  seconds: number
  /** Brightness at its peak, where 1 is white on screen. */
  light: number
  fireball: boolean
  /** Picks its colour, 0..1. */
  tint: number
}

const start = startSeconds(timeTuning)
const radians = Math.PI / 180

const within = (span: { min: number; max: number }, random: number) => span.min + (span.max - span.min) * random

function toward(x: number, y: number, z: number): Vec3 {
  const length = Math.hypot(x, y, z)
  return { x: x / length, y: y / length, z: z / length }
}

/** The meteor numbered `i` since the game started, and when it lights up in real seconds from then. */
function meteor(i: number, tuning: Tuning): Omit<Meteor, 'age'> & { began: number } {
  const random = (what: number) => hash2(i, what, tuning.seed)
  const fireball = random(0) < tuning.fireballs
  const kind = fireball ? tuning.fireball : tuning
  const seconds = within(kind.seconds, random(1))
  const light = within(kind.light, random(2) ** tuning.faintBias)

  // The middle of its path, km from the ground.
  const up = within(tuning.elevationDeg, random(3) ** tuning.lowBias) * radians
  const round = random(4) * 2 * Math.PI
  const distance = Math.min(tuning.farthest, tuning.height / Math.sin(up))
  const x = Math.sin(round) * Math.cos(up) * distance
  const y = Math.sin(up) * distance
  const z = -Math.cos(round) * Math.cos(up) * distance

  // Half its flight, coming down from any side.
  const steep = within(tuning.steepDeg, random(5)) * radians
  const heading = random(6) * 2 * Math.PI
  const half = (within(kind.speed, random(7)) * seconds) / 2
  const dx = Math.sin(heading) * Math.cos(steep) * half
  const dy = -Math.sin(steep) * half
  const dz = -Math.cos(heading) * Math.cos(steep) * half

  return {
    began: i * tuning.everySeconds + (random(8) * 2 - 1) * tuning.jitterSeconds,
    from: toward(x - dx, y - dy, z - dz),
    to: toward(x + dx, y + dy, z + dz),
    seconds,
    light,
    fireball,
    tint: random(9),
  }
}

/** Those in the sky now, and those that went out less than `lingers` real seconds ago. */
export function meteorsAt(absSeconds: number, lingers = 0, tuning: Tuning = meteorTuning): Meteor[] {
  const t = (absSeconds - start) / timeTuning.clockRate
  const longest = tuning.fireball.seconds.max + lingers + tuning.jitterSeconds
  const first = Math.max(0, Math.ceil((t - longest) / tuning.everySeconds))
  const last = Math.floor((t + tuning.jitterSeconds) / tuning.everySeconds)
  const found: Meteor[] = []
  for (let i = first; i <= last; i += 1) {
    const { began, ...rest } = meteor(i, tuning)
    const age = t - began
    if (age >= 0 && age < rest.seconds + lingers) found.push({ ...rest, age })
  }
  return found
}
