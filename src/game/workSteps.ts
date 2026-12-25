/**
 * Steps that are worked at, not pressed: clearing dust with the rotor wash, filming, a radar
 * survey, and jobs with the winch. The content's form of each, and nothing that needs the
 * missions themselves (mission.ts parses with this). What moves each one on is in its own
 * module: rotorWash.ts, video.ts, radar.ts and winch.ts, run every tick by work.ts.
 */

/** What Ginny carries on the winch. */
export const cargoKinds = ['marker', 'station', 'probe', 'ear'] as const
export type CargoKind = (typeof cargoKinds)[number]

/**
 * What a winch step wants. `set`: lower it to the ground inside the radius and let go.
 * `probe`: hold it still, hanging inside the opening, for `seconds`. `overnight`: the set-down
 * cargo has stood through a night. `collect`: hook it again and wind it in.
 */
export const winchJobs = ['set', 'probe', 'overnight', 'collect'] as const
export type WinchJob = (typeof winchJobs)[number]

export type WorkStep =
  /** Hover low inside the shot's radius (and height band) until the wash has cleared the dust. No file. */
  | { kind: 'clear'; seconds: number }
  /** A framed picture held while the camera records, for this long in one take. Makes a file. */
  | { kind: 'film'; seconds: number }
  /** Fly the ground radar along a survey (src/config/radar.ts) until `share` of it is drawn. Makes a file. */
  | { kind: 'trace'; survey: string; share: number }
  /** A job for the winch. No file. */
  | { kind: 'winch'; job: WinchJob; cargo: CargoKind; seconds: number }

export type WorkKind = WorkStep['kind']

const keys: Record<WorkKind, readonly string[]> = {
  clear: ['seconds'],
  film: ['seconds'],
  trace: ['survey', 'share'],
  winch: ['job', 'cargo', 'seconds'],
}
export const workKinds = Object.keys(keys) as WorkKind[]

/** The "clear", "film", "trace" or "winch" object of a raw shot, or undefined when it has none. */
export function parseWork(raw: Record<string, unknown>, label: string): WorkStep | undefined {
  const kinds = workKinds.filter((kind) => raw[kind] !== undefined)
  if (kinds.length === 0) return undefined
  if (kinds.length > 1) throw new Error(`${label}: one of "clear", "film", "trace" or "winch"`)
  const kind = kinds[0]
  const value = raw[kind]
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error(`${label}: "${kind}" must be an object`)
  const item = value as Record<string, unknown>
  const extra = Object.keys(item).filter((key) => !keys[kind].includes(key))
  if (extra.length > 0) throw new Error(`${label}: "${kind}" does not take ${extra.join(', ')}`)
  const seconds = (fallback?: number): number => {
    const number = item.seconds ?? fallback
    if (typeof number !== 'number' || !(number > 0)) throw new Error(`${label}: "${kind}" needs positive "seconds"`)
    return number
  }
  switch (kind) {
    case 'clear':
    case 'film':
      return { kind, seconds: seconds() }
    case 'trace': {
      if (typeof item.survey !== 'string' || item.survey.length === 0) throw new Error(`${label}: "trace" needs a "survey"`)
      const share = item.share ?? 1
      if (typeof share !== 'number' || !(share > 0 && share <= 1)) throw new Error(`${label}: "share" is a fraction, 0 to 1`)
      return { kind, survey: item.survey, share }
    }
    case 'winch': {
      const job = winchJobs.find((name) => name === item.job)
      const cargo = cargoKinds.find((name) => name === item.cargo)
      if (!job) throw new Error(`${label}: "job" must be one of ${winchJobs.join(', ')}`)
      if (!cargo) throw new Error(`${label}: "cargo" must be one of ${cargoKinds.join(', ')}`)
      return { kind, job, cargo, seconds: seconds(job === 'probe' ? undefined : 1) }
    }
  }
}
