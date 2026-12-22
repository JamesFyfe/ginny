import { describe, expect, it } from 'vitest'
import { completeMissionNow, createCampaign, stepCampaign, type Campaign } from './campaign.ts'
import { closeDebrief, fileDebriefs, spendBattery, spendText, waitsForDebrief } from './debrief.ts'

const open = (campaign: Campaign) => campaign.missions.filter((m) => m.status === 'available' || m.status === 'active').map((m) => m.id)

describe('debrief', () => {
  it('counts battery spent against every open mission', () => {
    const start = createCampaign()
    const ids = open(start)
    expect(ids.length).toBeGreaterThan(0)
    const spent = spendBattery(spendBattery(start, 2), 1.5)
    for (const id of ids) expect(spent.missionSpend[id]).toBeCloseTo(3.5)
    // Charging adds nothing.
    expect(spendBattery(spent, -4).missionSpend).toEqual(spent.missionSpend)
  })

  it('tracks rotor draw through a tick', () => {
    const start = createCampaign()
    const after = stepCampaign(start, { dt: 10, drawWatts: 360, roverDistance: 5, airborne: true, rotorSpeed: 1, agl: 3 })
    const drained = start.batteryWh - after.batteryWh
    expect(drained).toBeGreaterThan(0)
    expect(after.missionSpend[open(start)[0]!]).toBeCloseTo(drained)
  })

  it('queues a debrief on completion, moves the award to the log and clears the notice', () => {
    const start = spendBattery(createCampaign(), 4)
    const done = completeMissionNow(start, 'test-flight')
    const filed = fileDebriefs(start, done)
    expect(filed.debriefs).toHaveLength(1)
    const [debrief] = filed.debriefs
    expect(debrief).toMatchObject({ missionId: 'test-flight', insight: 3, spentWh: 4, team: [] })
    expect(filed.notice).not.toMatch(/Check on Percy complete/)
    expect(filed.log.at(-1)).toMatchObject({ text: 'Check on Percy complete. Insight +3.', read: true })
    expect(filed.missionSpend['test-flight']).toBeUndefined()
    expect(closeDebrief(filed).debriefs).toHaveLength(0)
  })

  it('formats the battery used', () => {
    expect(spendText({ spentWh: 4.25, packWh: 40 })).toEqual({ wh: '4.3 Wh', pack: '11% of the pack' })
    expect(spendText({ spentWh: 52, packWh: 40 })).toEqual({ wh: '52 Wh', pack: '130% of the pack' })
  })

  it('sends analyses and mission story messages to the debrief, not the toasts', () => {
    expect(waitsForDebrief('analysis-spherule-glass')).toBe(true)
    expect(waitsForDebrief('lake-named')).toBe(true)
    expect(waitsForDebrief('quarry-lake-beds')).toBe(false)
    expect(waitsForDebrief('find-pebbles')).toBe(false)
  })
})
