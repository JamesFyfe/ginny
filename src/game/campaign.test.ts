import { describe, expect, it } from 'vitest'
import { timeTuning } from '../config/time.ts'
import { powerTuning } from '../config/power.ts'
import {
  acceptTestFlight,
  createCampaign,
  describeTransfer,
  formatDuration,
  hasUnsavedProgress,
  skipLink,
  stepCampaign,
  takePhoto,
  waitSeconds,
  waitUntilCharged,
} from './campaign.ts'
import { batteryFraction } from './power.ts'
import { clockAt } from './time.ts'

const tick = (dt: number, drawWatts = 0, roverDistance = 0) => ({ dt, drawWatts, roverDistance })

describe('test flight loop', () => {
  it('starts full, on sol 1 at 10:00, with the test flight available', () => {
    const campaign = createCampaign()
    expect(campaign.batteryWh).toBe(powerTuning.capacityWh)
    expect(campaign.insight).toBe(0)
    expect(formatClockSol(campaign.absSeconds)).toBe('Sol 1')
    expect(campaign.missions[0]).toEqual({ id: 'test-flight', status: 'available' })
  })

  it('rejects a picture until the mission is active and the helicopter is high enough', () => {
    const fresh = createCampaign()
    const early = takePhoto(fresh, 12, true, true)
    expect(early.files).toEqual([])
    expect(early.notice).toMatch(/Accept the test flight/)

    const accepted = acceptTestFlight(fresh)
    expect(accepted.missions[0]?.status).toBe('active')
    expect(takePhoto(accepted, 12, false, true).notice).toMatch(/Lift off/)
    const chase = takePhoto(accepted, 12, true, false)
    expect(chase.notice).toBe('Switch to the onboard camera (C) to take the picture.')
    expect(chase.files).toEqual([])
    expect(chase.missions[0]?.status).toBe('active')
    const low = takePhoto(accepted, 9.9, true, true)
    expect(low.notice).toMatch(/10 m/)
    expect(low.files).toEqual([])
    expect(low.missions[0]?.status).toBe('active')
  })

  it('stores a picture at 10 m and pays 15 Insight once the rover has it', () => {
    const shot = takePhoto(acceptTestFlight(createCampaign()), 10, true, true)
    expect(shot.files[0]).toMatchObject({ bytes: 1_600_000, agl: 10 })
    expect(shot.missions[0]?.status).toBe('captured')
    expect(shot.outbound[0]?.transfer.bytesSent).toBe(0)

    const done = stepCampaign(shot, tick(20))
    expect(done.insight).toBe(15)
    expect(done.notice).toMatch(/Insight \+15/)
    expect(done.missions[0]?.status).toBe('complete')
    expect(done.files).toEqual([])
    expect(done.outbound).toEqual([])
  })

  it('does not move bytes beyond radio range', () => {
    const shot = takePhoto(acceptTestFlight(createCampaign()), 12.4, true, true)
    const held = stepCampaign(shot, tick(20, 0, 400))
    expect(held.insight).toBe(0)
    expect(held.outbound[0]?.transfer.bytesSent).toBe(0)
    expect(held.missions[0]?.status).toBe('captured')
    expect(describeTransfer(held.outbound[0]!, 400)).toMatch(/no link/)
  })

  it('pays the bonus on the target sol and only the base after it', () => {
    const shot = takePhoto(acceptTestFlight(createCampaign()), 11, true, true)
    const onTime = stepCampaign(
      { ...shot, absSeconds: shot.absSeconds + timeTuning.solSeconds },
      tick(20),
    )
    expect(clockAt(onTime.absSeconds, timeTuning).sol).toBe(2)
    expect(onTime.insight).toBe(15)

    const late = stepCampaign(
      { ...shot, absSeconds: shot.absSeconds + timeTuning.solSeconds * 2 },
      tick(20),
    )
    expect(clockAt(late.absSeconds, timeTuning).sol).toBe(3)
    expect(late.insight).toBe(10)
    expect(late.notice).toBe('Insight +10.')
  })
})

describe('time skips', () => {
  it('charges through the night and stops once the pack is full', () => {
    const night = { ...createCampaign(), absSeconds: 0, batteryWh: 0.5 }
    const charged = waitUntilCharged(night, 0)
    expect(batteryFraction(charged.batteryWh, powerTuning)).toBeGreaterThanOrEqual(0.995)
    expect(charged.absSeconds).toBeGreaterThan(3 * 3600)
    expect(charged.absSeconds - night.absSeconds).toBeLessThan(timeTuning.solSeconds * 2)
    expect(charged.notice).toMatch(/Waited/)
  })

  it('does not skip time when the link cannot carry the file', () => {
    const shot = takePhoto(acceptTestFlight(createCampaign()), 15, true, true)
    const skipped = skipLink(shot, 400)
    expect(skipped.absSeconds).toBe(shot.absSeconds)
    expect(skipped.outbound[0]?.transfer.bytesSent).toBe(0)
    expect(skipped.notice).toMatch(/No link/)
  })

  it('finishes a send beside the rover when the wait is skipped', () => {
    const shot = takePhoto(acceptTestFlight(createCampaign()), 15, true, true)
    const skipped = skipLink(shot, 0)
    expect(skipped.insight).toBe(15)
    expect(skipped.outbound).toEqual([])
  })

  it('leaves a full pack alone', () => {
    const full = createCampaign()
    expect(waitUntilCharged(full, 0)).toBe(full)
    expect(waitSeconds(full, 0, 0)).toBe(full)
  })
})

describe('battery empty', () => {
  it('warns once when a flight drains the pack', () => {
    const drained = stepCampaign(createCampaign(), tick(200, 350))
    expect(drained.batteryWh).toBe(0)
    expect(drained.notice).toMatch(/battery is empty/i)
    const again = stepCampaign(drained, tick(1, 350))
    expect(again.notice).toBe(drained.notice)
    expect(again.noticeId).toBe(drained.noticeId)
  })
})

describe('duration labels', () => {
  it('formats seconds, minutes, and hours', () => {
    expect(formatDuration(20)).toBe('20 s')
    expect(formatDuration(3600)).toBe('1 h')
    expect(formatDuration(5400)).toBe('1 h 30 min')
  })
})

describe('unsaved progress', () => {
  it('is the photo and the insight, not the clock', () => {
    const saved = createCampaign()
    const later = stepCampaign(saved, tick(30))
    expect(hasUnsavedProgress(later, saved)).toBe(false)
    const shot = takePhoto(acceptTestFlight(saved), 12, true, true)
    expect(hasUnsavedProgress(shot, saved)).toBe(true)
  })
})

function formatClockSol(absSeconds: number): string {
  return `Sol ${clockAt(absSeconds, timeTuning).sol}`
}
