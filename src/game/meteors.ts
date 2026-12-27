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

export type MeteorStreak = {
  /** Relative size, 0..1, and real seconds of light. */
  size: number
  seconds: number
  /** Brightness at its peak, where 1 is white on screen. */
  light: number
}

export type Meteor = MeteorStreak & {
  /** Where in the sky it lights up and where it goes out: directions from the ground. East is +X, north is -Z. */
  from: Vec3
  to: Vec3
  /** Real seconds since it lit up. Past `seconds` it has gone out, and only its trail is left. */
  age: number
  fireball: boolean
  /** Seconds into the flight when it flares and any fragments separate. Zero for a steady burn. */
  flashAt: number
  fragments: (MeteorStreak & { drag: number })[]
  /** Picks its colour, 0..1. */
  tint: number
}

const start = startSeconds(timeTuning)
const radians = Math.PI / 180

const within = (span: { min: number; max: number }, random: number) => span.min + (span.max - span.min) * random

/** Distance along the parent's path in seconds of travel at its speed. Pieces start at that speed, then fall behind. */
export function streakDistance(age: number, drag: number): number {
  // Solve age = distance + drag * distance², including zero drag for the parent.
  return (2 * age) / (1 + Math.sqrt(1 + 4 * drag * age))
}

function toward(x: number, y: number, z: number): Vec3 {
  const length = Math.hypot(x, y, z)
  return { x: x / length, y: y / length, z: z / length }
}

/** The meteor numbered `i` since the game started, and when it lights up in real seconds from then. */
function meteor(i: number, tuning: Tuning): Omit<Meteor, 'age'> & { began: number } {
  const random = (what: number) => hash2(i, what, tuning.seed)
  const size = (1 - random(0)) ** tuning.sizeBias
  const fireball = size >= tuning.fireballSize
  const seconds = within(tuning.seconds, size ** 2)
  const light = within(tuning.light, size ** 2)
  const { breakup } = tuning
  const splits = size >= breakup.minSize && random(1) < breakup.chance
  const flashAt = splits || fireball ? seconds * within(splits ? breakup.at : tuning.flash, random(2)) : 0
  const fragments: Meteor['fragments'] = []
  if (splits) {
    const count = 1 + Math.floor(random(10) * breakup.pieces.length)
    for (let j = 0; j < count; j += 1) {
      const piece = breakup.pieces[j]
      fragments.push({
        size: size * piece.size,
        seconds: (seconds - flashAt) * piece.lifetime,
        light: light * piece.size ** 2,
        drag: piece.drag * (1 + (2 * random(11 + j) - 1) * breakup.dragVariation),
      })
    }
  }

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
  const slow = within(tuning.fireballSpeed, random(7))
  const fast = within(tuning.speed, random(7))
  const speed = fast + (slow - fast) * size ** 2
  const half = (speed * seconds) / 2
  const dx = Math.sin(heading) * Math.cos(steep) * half
  const dy = -Math.sin(steep) * half
  const dz = -Math.cos(heading) * Math.cos(steep) * half

  return {
    began: i * tuning.everySeconds + (random(8) * 2 - 1) * tuning.jitterSeconds,
    from: toward(x - dx, y - dy, z - dz),
    to: toward(x + dx, y + dy, z + dz),
    size,
    seconds,
    light,
    fireball,
    flashAt,
    fragments,
    tint: random(9),
  }
}

/** Those in the sky now, and those that went out less than `lingers` real seconds ago. */
export function meteorsAt(absSeconds: number, lingers = 0, tuning: Tuning = meteorTuning): Meteor[] {
  const t = (absSeconds - start) / timeTuning.clockRate
  const longest = tuning.seconds.max + lingers + tuning.jitterSeconds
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
