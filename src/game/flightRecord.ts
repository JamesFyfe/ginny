import { recordTuning } from '../config/flightRecord.ts'

/** Where Ginny has stood on open ground, for her footprints. */
export type LandingMark = { x: number; z: number; yaw: number }

/** Every flight so far. A crash rewinds it with the rest of the campaign. */
export type FlightRecord = {
  /** Flights finished with a landing. */
  flights: number
  /** Real seconds in the air, and metres flown over the ground. */
  seconds: number
  metres: number
  /** The farthest single flight, m, the highest above the ground, m, and the fastest over it, m/s. */
  longest: number
  highest: number
  fastest: number
  /** The flight under way; zero on the ground. */
  now: { seconds: number; metres: number }
  /** Oldest first. A dust storm wipes them out. */
  marks: readonly LandingMark[]
}

const grounded = { seconds: 0, metres: 0 }

export function emptyRecord(): FlightRecord {
  return { flights: 0, seconds: 0, metres: 0, longest: 0, highest: 0, fastest: 0, now: grounded, marks: [] }
}

export type RecordTick = {
  dt: number
  airborne: boolean
  /** Height above the ground, m, and speed over it, m/s. */
  agl: number
  speed: number
  /** Where she is, or undefined when that is not known. */
  at?: LandingMark
  onPad: boolean
  /** A dust storm is overhead. */
  storm: boolean
}

/** One tick of the record. The same object comes back when nothing changed. */
export function stepRecord(record: FlightRecord, tick: RecordTick): FlightRecord {
  const swept = tick.storm && record.marks.length > 0 ? { ...record, marks: [] } : record
  if (tick.airborne) {
    const metres = Math.max(0, tick.speed) * tick.dt
    const now = { seconds: swept.now.seconds + tick.dt, metres: swept.now.metres + metres }
    return {
      ...swept,
      seconds: swept.seconds + tick.dt,
      metres: swept.metres + metres,
      longest: Math.max(swept.longest, now.metres),
      highest: Math.max(swept.highest, tick.agl),
      fastest: Math.max(swept.fastest, tick.speed),
      now,
    }
  }
  if (swept.now.seconds === 0) return swept
  const landed = { ...swept, now: grounded, flights: swept.flights + (swept.now.seconds >= recordTuning.leastSeconds ? 1 : 0) }
  const { at } = tick
  if (!at || tick.onPad || tick.storm || tick.agl > recordTuning.markHeight) return landed
  const apart = landed.marks.filter((mark) => Math.hypot(mark.x - at.x, mark.z - at.z) >= recordTuning.markApart)
  return { ...landed, marks: [...apart, { x: at.x, z: at.z, yaw: at.yaw }].slice(-recordTuning.mostMarks) }
}

const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0)

/** A record from a save, on the ground. Older saves have none, and start from nothing. */
export function soundRecord(saved: Partial<FlightRecord> | undefined): FlightRecord {
  const marks = Array.isArray(saved?.marks) ? saved.marks.filter((mark) => [mark?.x, mark?.z, mark?.yaw].every(Number.isFinite)) : []
  return {
    flights: count(saved?.flights),
    seconds: count(saved?.seconds),
    metres: count(saved?.metres),
    longest: count(saved?.longest),
    highest: count(saved?.highest),
    fastest: count(saved?.fastest),
    now: grounded,
    marks: marks.slice(-recordTuning.mostMarks),
  }
}

/** "48 s", "12 min", "1 h 5 min". */
export function flightTime(seconds: number): string {
  if (seconds < 60) return `${Math.floor(seconds)} s`
  const minutes = Math.floor(seconds / 60)
  return minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} h ${minutes % 60} min`
}

/** "640 m", "3.2 km". */
export function flightDistance(metres: number): string {
  return metres < 1000 ? `${Math.floor(metres)} m` : `${(metres / 1000).toFixed(1)} km`
}
