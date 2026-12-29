import { describe, expect, it } from 'vitest'
import { recordTuning } from '../config/flightRecord.ts'
import { campaignFromSave, cloneCampaign, createCampaign, stepCampaign } from './campaign.ts'
import { emptyRecord, flightDistance, flightTime, soundRecord, stepRecord, type FlightRecord, type RecordTick } from './flightRecord.ts'
import { saveFromCampaign } from '../state/save.ts'

const parked: RecordTick = { dt: 0.1, airborne: false, agl: 0, speed: 0, at: { x: 0, z: 0, yaw: 0 }, onPad: false, storm: false }
const land = (record: FlightRecord, tick: Partial<RecordTick> = {}) => stepRecord(record, { ...parked, ...tick })

function fly(record: FlightRecord, seconds: number, speed: number, agl = 5): FlightRecord {
  let next = record
  for (let i = 0; i < Math.round(seconds * 10); i += 1) next = stepRecord(next, { ...parked, airborne: true, agl, speed })
  return next
}

describe('flight record', () => {
  it('adds up flights and keeps the best of each', () => {
    const first = land(fly(emptyRecord(), 10, 8, 12))
    const second = land(fly(first, 20, 3, 4), { at: { x: 30, z: 0, yaw: 1 } })
    expect(second.flights).toBe(2)
    expect(second.seconds).toBeCloseTo(30)
    expect(second.metres).toBeCloseTo(140)
    expect(second.longest).toBeCloseTo(80)
    expect(second.highest).toBe(12)
    expect(second.fastest).toBe(8)
    expect(second.marks).toHaveLength(2)
  })

  it('does not count a bounce', () => {
    expect(land(fly(emptyRecord(), recordTuning.leastSeconds / 2, 0)).flights).toBe(0)
  })

  it('changes nothing while parked', () => {
    const record = land(fly(emptyRecord(), 5, 2))
    expect(land(record)).toBe(record)
  })

  it('leaves no marks on Percy or on a rock, one per spot, and only so many', () => {
    expect(land(fly(emptyRecord(), 5, 2), { onPad: true }).marks).toEqual([])
    expect(land(fly(emptyRecord(), 5, 2), { agl: 0.4 }).marks).toEqual([])
    const twice = land(fly(land(fly(emptyRecord(), 5, 2)), 5, 2), { at: { x: 0.2, z: 0, yaw: 2 } })
    expect(twice.marks).toEqual([{ x: 0.2, z: 0, yaw: 2 }])
    let many = emptyRecord()
    for (let i = 0; i < recordTuning.mostMarks + 5; i += 1) many = land(fly(many, 2, 2), { at: { x: i * 10, z: 0, yaw: 0 } })
    expect(many.marks).toHaveLength(recordTuning.mostMarks)
    expect(many.marks[0].x).toBe(50)
  })

  it('loses its marks, and nothing else, to a dust storm', () => {
    const record = land(fly(emptyRecord(), 5, 2))
    expect(land(record, { storm: true })).toEqual({ ...record, marks: [] })
  })

  it('is kept by the campaign, its snapshots and its saves', () => {
    const tick = { dt: 0.1, drawWatts: 0, roverDistance: 50, craft: { x: 40, z: 5, agl: 0 }, yaw: 0.5 }
    let live = createCampaign()
    const before = cloneCampaign(live)
    for (let i = 0; i < 30; i += 1) live = stepCampaign(live, { ...tick, airborne: true, agl: 6, speed: 4, rotorSpeed: 0.8 })
    live = stepCampaign(live, { ...tick, grounded: true, airborne: false, agl: 0, speed: 0, rotorSpeed: 0.8 })
    expect(live.record).toMatchObject({ flights: 1, highest: 6, marks: [{ x: 40, z: 5, yaw: 0.5 }] })
    expect(before.record).toEqual(emptyRecord())
    expect(campaignFromSave(JSON.parse(JSON.stringify(saveFromCampaign(live)))).record).toEqual(live.record)
  })

  it('mends an old or broken save', () => {
    expect(soundRecord(undefined)).toEqual(emptyRecord())
    expect(soundRecord({ flights: Number.NaN, marks: [{ x: 1, z: 2, yaw: 0 }, null as never] })).toEqual({ ...emptyRecord(), marks: [{ x: 1, z: 2, yaw: 0 }] })
  })

  it('reads plainly', () => {
    expect([flightTime(48.9), flightTime(725), flightTime(3900)]).toEqual(['48 s', '12 min', '1 h 5 min'])
    expect([flightDistance(640.7), flightDistance(3240)]).toEqual(['640 m', '3.2 km'])
  })
})
