import { describe, expect, it } from 'vitest'
import { percyHolds } from '../config/holds.ts'
import { roverTuning } from '../config/rover.ts'
import { timeTuning } from '../config/time.ts'
import { createCampaign } from './campaign.ts'
import { roverDrivePlan, roverRoute, stepRover, type MissionHoldState, type RoverState } from './rover.ts'

/**
 * Percy's timed holds (docs/percy.md): across each of the first three areas it
 * should reach the next stop about when the player finishes the area's last
 * mission, so nobody waits on it for long.
 */
const rate = timeTuning.clockRate
const sol = timeTuning.solSeconds
const hr = sol / 24
const realMinute = 60 * rate
const d = roverRoute.stopDistances

const legs: readonly (readonly string[])[] = [
  ['lines-in-the-sand', 'resource-scanner', 'black-sand'],
  ['black-beads', 'scout-percys-path', 'the-black-boulder', 'rounded-pebbles'],
  ['the-view-from-the-butte'],
]

/**
 * A player who takes `share` of each mission's expected minutes, starting each leg
 * at the morning drive window. Percy re-plans every real second, as in play. A
 * mission opens once the last is done and Percy has reached its stop. Returns how
 * long, in game seconds, the player waited for Percy to reach the next stop after
 * the leg's last mission (negative: Percy was there first), and every wait on the way.
 */
function playLeg(leg: number, share: number): { wait: number; waits: number[] } {
  const ids = legs[leg]
  const base = createCampaign().missions
  const first = base.findIndex((state) => state.id === ids[0])
  const statuses: MissionHoldState[] = base.map((state, i) => ({ id: state.id, status: i < first ? 'complete' : 'locked', availableAt: null }))
  let rover: RoverState = {
    distance: d[leg],
    stop: leg,
    science: roverRoute.science.filter((site) => site.distance < d[leg] - 1e-3).length,
    extra: roverRoute.extraScience.filter((site) => site.distance < d[leg] - 1e-3).length,
  }
  let now = roverTuning.driveStartHour * hr
  let arrived = Infinity
  const drive = (until: number, done?: () => boolean) => {
    while (now < until - 1e-6 && !done?.()) {
      const dt = Math.min(rate, until - now)
      const plan = roverDrivePlan(rover, statuses, now)
      rover = stepRover(rover, dt, now, plan.canDepart, Infinity, roverRoute, roverTuning, timeTuning, plan).rover
      now += dt
      if (rover.stop > leg && arrived === Infinity) arrived = now
    }
  }
  const waits: number[] = []
  for (const id of ids) {
    const hold = percyHolds[id]
    // Locked until Percy reaches its stop.
    const opened = now
    drive(now + 2 * sol, () => rover.stop >= hold.stop)
    waits.push(now - opened)
    const state = statuses.find((item) => item.id === id)!
    state.status = 'available'
    state.availableAt = now
    drive(now + hold.minutes * share * realMinute)
    state.status = 'complete'
  }
  const finished = now
  drive(now + 2 * sol, () => rover.stop > leg)
  return { wait: arrived - finished, waits }
}

describe("Percy's pace on the first three legs", () => {
  it.each([0, 1, 2])('reaches the end of leg %i within about a real minute of a player taking the expected time', (leg) => {
    const { wait, waits } = playLeg(leg, 1)
    // Percy aims a little early (timedLead), so it is there just before the player, never long after.
    expect(wait, `wait ${(wait / realMinute).toFixed(2)} real min`).toBeLessThanOrEqual(realMinute)
    expect(wait, `early ${(-wait / realMinute).toFixed(2)} real min`).toBeGreaterThan(-2 * realMinute)
    for (const w of waits) expect(w).toBeLessThanOrEqual(1.1 * realMinute)
  })

  it.each([0, 1, 2])('keeps a fast player (half the time) waiting about three real minutes at most on leg %i', (leg) => {
    // Time to collect for the workshop: the idle line on the mission card says so.
    const { wait, waits } = playLeg(leg, 0.5)
    expect(wait, `wait ${(wait / realMinute).toFixed(2)} real min`).toBeLessThanOrEqual(3.25 * realMinute)
    for (const w of waits) expect(w).toBeLessThanOrEqual(2.5 * realMinute)
  })

  it('lets a slow player (a third longer) find Percy already at the next stop', () => {
    for (const leg of [0, 1, 2]) {
      const { wait } = playLeg(leg, 4 / 3)
      expect(wait).toBeLessThanOrEqual(0)
    }
  })
})
