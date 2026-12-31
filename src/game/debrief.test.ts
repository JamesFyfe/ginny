import { describe, expect, it } from 'vitest'
import { completeMissionNow, createCampaign, logOffers, stepCampaign, type Campaign } from './campaign.ts'
import { closeDebrief, fileDebriefs, spendBattery, spendText, waitsForDebrief } from './debrief.ts'
import { newlyOffered } from './upgrades.ts'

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
    const done = completeMissionNow(start, 'check-on-percy')
    const filed = fileDebriefs(start, done)
    expect(filed.debriefs).toHaveLength(1)
    const [debrief] = filed.debriefs
    expect(debrief).toMatchObject({ missionId: 'check-on-percy', insight: 3, spentWh: 4, team: [] })
    expect(filed.notice).not.toMatch(/Check on Percy complete/)
    expect(filed.log.at(-1)).toMatchObject({ text: 'Check on Percy complete. Insight +3.', read: true })
    expect(filed.missionSpend['check-on-percy']).toBeUndefined()
    expect(closeDebrief(filed).debriefs).toHaveLength(0)
  })

  it('shows the upgrades a mission opened, and files their update as read', () => {
    // Mission after mission, until one opens something.
    let start: Campaign = { ...createCampaign(), owned: ['scoop-1'] }
    let done = completeMissionNow(start, open(start)[0])
    for (let k = 0; k < 20 && newlyOffered(start, done).length === 0; k += 1) {
      start = done
      done = completeMissionNow(start, open(start)[0])
    }
    const offered = newlyOffered(start, done).map((def) => def.id)
    const filed = logOffers(start, fileDebriefs(start, done))
    expect(offered.length).toBeGreaterThan(0)
    expect(filed.debriefs.at(-1)!.upgrades).toEqual(offered)
    expect(filed.log.find((item) => item.text.startsWith('New in the workshop'))).toMatchObject({ read: true })
    // A mission that opens nothing says nothing.
    expect(fileDebriefs(createCampaign(), completeMissionNow(createCampaign(), 'check-on-percy')).debriefs[0].upgrades).toBeUndefined()
  })

  it('formats the battery used', () => {
    expect(spendText({ spentWh: 4.25, packWh: 40 })).toEqual({ wh: '4.3 Wh', pack: '11% of the pack' })
    expect(spendText({ spentWh: 52, packWh: 40 })).toEqual({ wh: '52 Wh', pack: '130% of the pack' })
  })

  it('sends analyses and mission story messages to the debrief, not the toasts', () => {
    expect(waitsForDebrief('analysis-spherule-glass')).toBe(true)
    expect(waitsForDebrief('lake-named')).toBe(true)
    expect(waitsForDebrief('quarry-lake-beds')).toBe(false)
    expect(waitsForDebrief('ginny-is-back')).toBe(false)
    expect(waitsForDebrief('find-pebbles')).toBe(false)
  })
})
