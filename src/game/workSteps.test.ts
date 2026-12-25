import { describe, expect, it } from 'vitest'
import { parseMissions } from './mission.ts'
import { parseWork } from './workSteps.ts'

const mission = (shot: Record<string, unknown>) => [{ id: 'm', title: 'M', briefing: 'B', purpose: ['science'], insight: 1, shots: [shot] }]

describe('worked steps', () => {
  it('parses each kind', () => {
    expect(parseWork({ clear: { seconds: 8 } }, 's')).toEqual({ kind: 'clear', seconds: 8 })
    expect(parseWork({ film: { seconds: 6 } }, 's')).toEqual({ kind: 'film', seconds: 6 })
    expect(parseWork({ trace: { survey: 'ice' } }, 's')).toEqual({ kind: 'trace', survey: 'ice', share: 1 })
    expect(parseWork({ winch: { job: 'set', cargo: 'marker' } }, 's')).toEqual({ kind: 'winch', job: 'set', cargo: 'marker', seconds: 1 })
    expect(parseWork({ label: 'x' }, 's')).toBeUndefined()
  })

  it('refuses what makes no sense', () => {
    expect(() => parseWork({ clear: { seconds: 0 } }, 's')).toThrow('seconds')
    expect(() => parseWork({ clear: { seconds: 1 }, film: { seconds: 1 } }, 's')).toThrow('one of')
    expect(() => parseWork({ winch: { job: 'throw', cargo: 'marker' } }, 's')).toThrow('job')
    expect(() => parseWork({ winch: { job: 'probe', cargo: 'probe' } }, 's')).toThrow('seconds')
    expect(() => parseMissions(mission({ label: 'L', site: 'quarry-floor', radius: 5, bytes: 10, clear: { seconds: 3 } }))).toThrow('bytes')
    expect(() => parseMissions(mission({ label: 'L', bytes: 10, film: { seconds: 3 } }))).toThrow('framed')
    expect(() => parseMissions(mission({ label: 'L', bytes: 10, frame: 'phobos' }))).toThrow('film')
  })

  it('makes a file of a clip or a survey, and none of a job', () => {
    const [job] = parseMissions(mission({ label: 'L', site: 'quarry-floor', radius: 5, clear: { seconds: 3 } }))
    expect(job.shots[0]).toMatchObject({ bytes: 0, landed: false, work: { kind: 'clear' } })
    const [clip] = parseMissions(mission({ label: 'L', bytes: 10, frame: 'phobos', landed: true, film: { seconds: 3 } }))
    expect(clip.shots[0]).toMatchObject({ bytes: 10, frame: 'phobos', work: { kind: 'film' } })
  })
})
