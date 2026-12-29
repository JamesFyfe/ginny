import { describe, expect, it } from 'vitest'
import { stormTuning } from '../config/storm.ts'
import { timeTuning } from '../config/time.ts'
import { flightTuning, physics } from '../config/tuning.ts'
import { createCampaign, currentStorm, pressingStorm, planSleep, sleepStep, stepCampaign, callStorm, type Campaign } from './campaign.ts'
import { createFlightState, flightFixedDt, stepFlight, type FlightState } from './flight.ts'
import { gustySpell } from './gusts.ts'
import { percyRests, roverRoute } from './rover.ts'
import { sleepOffers } from './sleep.ts'
import { airAt, beginStorm, buffetStick, dustSpeed, percyWaitsOut, pressing, shelterAt, stepStorms, stormAt, stormCoat, stormDust, stormFelt, withStorm, type StormState } from './storm.ts'
import { clockAt, marsHourSeconds } from './time.ts'
import { windTuning } from '../config/wind.ts'

const hour = marsHourSeconds(timeTuning)
const noon = 12 * hour
const flat = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }) }

/** Waking play from noon at `stop`, with nights slept through. Returns when each storm came up: play time and local hour. */
function play(hours: number, stop: number, start = noon, clear = true) {
  let state: StormState | undefined
  let abs = start
  const storms: { played: number; hour: number }[] = []
  for (let t = 0; t < hours * 3600; t += 1) {
    abs += timeTuning.clockRate
    if (clockAt(abs, timeTuning).hour > 18) abs += 12.5 * hour
    const before = state?.at
    state = stepStorms(state, { dt: 1, absSeconds: abs, stop, clear })
    if (state?.at != null && before == null) storms.push({ played: t, hour: clockAt(abs, timeTuning).hour })
  }
  return storms
}

describe('when storms come', () => {
  it('leaves the first two areas clear', () => {
    expect(play(6, 0)).toEqual([])
    expect(play(6, 1)).toEqual([])
  })

  it.each([0, 5_000, 123_456, 700_000])('comes one to three times, hours apart and by day (start +%i s)', (offset) => {
    // About three and a half hours of a four hour game are past the first two areas.
    const storms = play(3.5, stormTuning.minStop, noon + offset)
    expect(storms.length).toBeGreaterThanOrEqual(1)
    expect(storms.length).toBeLessThanOrEqual(3)
    for (let i = 1; i < storms.length; i += 1) expect(storms[i].played - storms[i - 1].played).toBeGreaterThan(stormTuning.gap.min)
    for (const storm of storms) {
      expect(storm.hour).toBeGreaterThanOrEqual(stormTuning.startHours.from)
      expect(storm.hour).toBeLessThanOrEqual(stormTuning.startHours.to + 0.1)
    }
    expect(play(20, stormTuning.minStop, noon + offset)).toHaveLength(stormTuning.maxCount)
  })

  it('waits for an urgent event or the last mission to be over', () => {
    expect(play(3, stormTuning.minStop, noon, false)).toEqual([])
  })
})

describe('a storm', () => {
  const state = beginStorm(undefined, noon)
  const after = (seconds: number) => stormAt(state, noon + seconds * timeTuning.clockRate)

  const { leadSeconds: lead, blowSeconds, leaveSeconds, arriveSeconds, buildSeconds, hazeSeconds } = stormTuning
  const end = lead + blowSeconds

  it('is seen two minutes before it hits, blows a minute and a half, moves off in sight and is gone', () => {
    expect(after(1)).toMatchObject({ phase: 'approaching', strength: 0, haze: 0 })
    expect(after(lead - buildSeconds.before - 1)?.strength).toBe(0)
    expect(after(lead + hazeSeconds.after)).toMatchObject({ phase: 'overhead', strength: 1, haze: 1 })
    expect(after(lead + 60)?.strength).toBe(1)
    expect(blowSeconds).toBe(90)
    expect(after(end + 1)).toMatchObject({ phase: 'leaving', strength: 0, left: 0, gameSecondsLeft: 0 })
    expect(after(end + leaveSeconds + 1)).toBeNull()
  })

  it('thickens and clears gradually: the dust first, then the wind', () => {
    let last = after(0)!
    for (let t = 1; t < end + leaveSeconds; t += 1) {
      const now = after(t)!
      expect(Math.abs(now.strength - last.strength)).toBeLessThan(0.06)
      expect(Math.abs(now.haze - last.haze)).toBeLessThan(0.06)
      last = now
    }
    expect(after(lead - 15)!.haze).toBeGreaterThan(0.2)
    expect(after(lead - 15)!.strength).toBe(0)
    expect(after(end + 5)!.haze).toBeGreaterThan(0.2)
  })

  it('comes from upwind, passes over and goes off downwind', () => {
    expect(after(1)!.front).toBeGreaterThan(2000)
    expect(after(lead + 10)).toMatchObject({ front: expect.any(Number) })
    expect(after(lead + 10)!.front).toBeLessThan(0)
    expect(after(lead + 10)!.back).toBeGreaterThan(0)
    expect(after(end + leaveSeconds - 1)!.back).toBeLessThan(-2000)
  })

  it('is on her a little before the foot of its front', () => {
    expect(after(lead - arriveSeconds - 1)).toMatchObject({ phase: 'approaching', hitsIn: 1 })
    expect(after(lead - arriveSeconds + 1)).toMatchObject({ phase: 'overhead', hitsIn: 0 })
  })

  it('is warned of a minute ahead, when Percy stops, and keeps them both down until the air is clear', () => {
    // Seen coming for most of a minute before the warning.
    expect(pressing(after(1))).toBeNull()
    expect(pressing(after(lead - arriveSeconds - 61))).toBeNull()
    expect(pressing(after(lead - arriveSeconds - 59))).not.toBeNull()
    expect(pressing(after(end + 1))).toBeNull()
    expect(percyWaitsOut(after(lead - arriveSeconds - 61))).toBe(false)
    expect(percyWaitsOut(after(lead - arriveSeconds - 59))).toBe(true)
    expect(percyWaitsOut(after(end + 1))).toBe(false)
  })

  it('coats Ginny and Percy as it blows, and the coat wears off slowly some time after', () => {
    const { hold, wear, full } = stormTuning.coat
    const coat = (seconds: number, from = state) => stormCoat(from, noon + seconds * timeTuning.clockRate)
    expect(stormCoat(undefined, noon)).toBe(0)
    expect(coat(lead - arriveSeconds)).toBe(0)
    expect(coat(lead + 15)).toBeGreaterThan(0.2)
    expect(coat(lead + full)).toBe(1)
    expect(coat(end + hold)).toBe(1)
    expect(coat(end + hold + wear / 2)).toBeCloseTo(0.5)
    expect(coat(end + hold + wear)).toBe(0)
    // It outlives the storm's own record, and one called up over it goes on from there.
    const gone = stepStorms({ ...state, wait: 5000 }, { dt: 1, absSeconds: noon + (end + leaveSeconds + 1) * timeTuning.clockRate, stop: 2, clear: true })
    expect(gone?.at).toBeNull()
    expect(coat(end + hold, gone)).toBe(1)
    const again = beginStorm(gone, noon + (end + hold) * timeTuning.clockRate)
    expect(coat(end + hold, again)).toBe(1)
  })

  it('has Percy put its head and arm away from the warning until the air is clear, and at night', () => {
    expect(percyRests(noon, null)).toBe(false)
    expect(percyRests(noon, after(lead - arriveSeconds - 61))).toBe(false)
    expect(percyRests(noon, after(lead - arriveSeconds - 59))).toBe(true)
    expect(percyRests(noon, after(end + 1))).toBe(false)
    for (const night of [0, 5, 19, 23]) expect(percyRests(night * hour, null)).toBe(true)
    // Up again as the morning's wake-up comes, just before it drives.
    expect(percyRests(6.46 * hour, null)).toBe(false)
    expect(percyRests(17.9 * hour, null)).toBe(false)
  })

  it('blows its dust past Ginny however fast it carries her', () => {
    expect(dustSpeed(36, 0)).toBe(36)
    for (const speed of [10, 25, 36, 50]) expect(dustSpeed(36, speed) - speed).toBeGreaterThanOrEqual(15)
    const free = fly(() => ({ pitch: 0, roll: 0 }), 12)
    expect(stormTuning.speed).toBeGreaterThan(Math.hypot(free.velocity.x, free.velocity.z) + 8)
  })

  it('blows far harder than the breeze, from one side', () => {
    const at = noon + (stormTuning.leadSeconds + 40) * timeTuning.clockRate
    const air = airAt(at, stormAt(state, at))
    expect(air.speed).toBeGreaterThan(18)
    const off = Math.abs(((air.fromDeg - state.fromDeg + 540) % 360) - 180)
    expect(off).toBeLessThanOrEqual(stormTuning.swingDeg)
  })
})

/** `seconds` of assisted flight from 25 m up as the storm blows, the player holding `stick`. */
function fly(stick: (state: FlightState) => { pitch: number; roll: number }, seconds: number, shelter = 0): FlightState {
  const storms: StormState = { count: 1, wait: null, at: 0, fromDeg: 0 }
  let state = createFlightState({ position: { x: 0, y: 25, z: 0 }, airborne: true, rotorSpeed: 0.9, collective: 0.9 })
  for (let t = 0; t < seconds; t += flightFixedDt) {
    const storm = stormAt(storms, (stormTuning.leadSeconds + stormTuning.buildSeconds.after + t) * timeTuning.clockRate)
    const felt = stormFelt(storm, state.position.y, shelter)
    const config = withStorm({ ...flightTuning, windAccelX: 0, windAccelZ: 0 }, storm, felt)
    const input = buffetStick({ ...stick(state), yaw: 0, collective: 0, controlMode: 'assisted' as const }, storm, felt)
    state = stepFlight(state, input, flightFixedDt, config, flat)
    if (state.crashed || !state.airborne) break
  }
  return state
}

describe('flying in it', () => {
  it('carries her off even with the stick held hard into the wind', () => {
    // Blows from the north, toward +z. Nose down flies north.
    const held = fly(() => ({ pitch: -1, roll: 0 }), 12)
    expect(held.position.z).toBeGreaterThan(40)
    const free = fly(() => ({ pitch: 0, roll: 0 }), 12)
    expect(Math.hypot(free.velocity.x, free.velocity.z)).toBeGreaterThan(8)
  })

  it('pushes harder than she can lean against', () => {
    expect(stormTuning.push * stormTuning.leastWindScale).toBeGreaterThan(physics.gravity * Math.tan(flightTuning.maxTilt))
  })

  it('is weaker near the ground and much weaker behind shelter', () => {
    const storm = stormAt({ count: 1, wait: null, at: 0, fromDeg: 0 }, (stormTuning.leadSeconds + 40) * timeTuning.clockRate)
    const high = stormFelt(storm, windTuning.boundaryHeight, 0)
    expect(stormFelt(storm, 0, 0)).toBeLessThan(high * 0.4)
    expect(stormFelt(storm, windTuning.boundaryHeight, 1)).toBeLessThan(high * 0.4)
    // Parked or touching down in the open, her feet can still hold (legFriction).
    expect(stormFelt(storm, 0, 0) * stormTuning.push).toBeLessThan(flightTuning.legFriction * physics.gravity)
  })
})

describe('shelter', () => {
  // A ridge 6 m high running east-west, 10 m north of the origin.
  const ridge = (_x: number, z: number) => 6 * Math.max(0, 1 - Math.abs(z + 10) / 6)

  it('is behind a ridge, on the side away from the wind', () => {
    expect(shelterAt(0, 0, 0, 0, ridge)).toBeGreaterThan(0.9)
    expect(shelterAt(0, 0, 0, 180, ridge)).toBe(0)
    expect(shelterAt(0, 0, 20, 0, ridge)).toBe(0)
    expect(shelterAt(0, 0, 0, 0, () => 0)).toBe(0)
  })

  it('is close behind a boulder taller than she is', () => {
    const at = (z: number, height: number) => shelterAt(0, 0, 0, 0, () => 0, [{ x: 0, z, radius: 1, height }])
    expect(at(-2, 1.4)).toBeGreaterThan(0.9)
    expect(at(2, 1.4)).toBe(0)
    expect(at(-20, 1.4)).toBe(0)
    expect(at(-2, 0.3)).toBeLessThan(0.1)
  })
})

describe('the campaign in a storm', () => {
  const tick = { dt: 0.05, drawWatts: 0, roverDistance: 300, rotorSpeed: 0, grounded: true, agl: 0 }
  const from = (over: Partial<Campaign> = {}): Campaign => callStorm({ ...createCampaign(), absSeconds: noon, batteryWh: 2, ...over })
  const run = (campaign: Campaign, seconds: number, shelter = 0) => {
    let next = campaign
    for (let t = 0; t < seconds; t += tick.dt) next = stepCampaign(next, { ...tick, craft: { x: 300, z: 300, agl: 0, shelter } })
    return next
  }

  it('tells of higher winds as it is sighted, warns a minute before she is in it, and says once it has passed', () => {
    const start = from()
    expect(start.notice).toContain('higher wind activity')
    expect(start.logOnly).toBe(false)
    const near = run(start, stormTuning.leadSeconds - stormTuning.arriveSeconds - stormTuning.warnSeconds - 1)
    expect(near.noticeId).toBe(start.noticeId)
    expect(pressingStorm(near)).toBeNull()
    const warned = run(near, 2)
    expect(warned.notice).toContain('Dust storm approaching')
    expect(pressingStorm(warned)).not.toBeNull()
    const done = run(start, stormTuning.leadSeconds + stormTuning.blowSeconds + 1)
    expect(currentStorm(done)?.phase).toBe('leaving')
    expect(pressingStorm(done)).toBeNull()
    expect(done.notice).toBe('The dust storm has passed.')
    expect(done.storms?.count).toBe(1)
    expect(done.storms?.wait).toBeGreaterThan(stormTuning.gap.min - 60)
    // Said once; out of sight it is forgotten, and the wait drawn as it cleared runs on.
    const gone = run(done, stormTuning.leaveSeconds + 1)
    expect(gone.noticeId).toBe(done.noticeId)
    expect(gone.storms).toMatchObject({ at: null, count: 1 })
    expect(gone.storms!.wait!).toBeLessThanOrEqual(done.storms!.wait!)
  })

  it('coats an open panel, and much less behind shelter', () => {
    const whole = stormTuning.leadSeconds + stormTuning.blowSeconds
    const open = run(from(), whole).panelDust
    const sheltered = run(from(), whole, 1).panelDust
    expect(open).toBeGreaterThan(0.25)
    expect(open).toBeLessThan(0.5)
    expect(sheltered).toBeLessThan(0.1)
    expect(stormDust(0.2, null, 100)).toBe(0.2)
  })

  it('takes most of the sun off the panel', () => {
    const dark = run(from(), stormTuning.leadSeconds + 40)
    const gained = run(dark, 10).batteryWh - dark.batteryWh
    const clear = { ...dark, storms: undefined }
    expect(gained).toBeLessThan((run(clear, 10).batteryWh - clear.batteryWh) * 0.2)
  })

  it('holds Percy until it is over', () => {
    const stop = 2
    // Everything done, so Percy is free to drive to the end.
    const drive = (campaign: Campaign) => ({
      ...campaign,
      missions: campaign.missions.map((item) => ({ ...item, status: 'complete' as const })),
      rover: { ...campaign.rover, stop, distance: roverRoute.stopDistances[stop] + 5 },
    })
    const storming = run(drive(from()), stormTuning.leadSeconds + 1)
    expect(storming.rover.distance).toBeGreaterThan(roverRoute.stopDistances[stop] + 5)
    expect(run(storming, 20).rover.distance).toBe(storming.rover.distance)
  })

  it('wakes her from another sleep with its warning', () => {
    const start = from()
    let step = { campaign: start, run: planSleep(start, 'sunrise', 300)!, done: false }
    for (let i = 0; i < 500 && !step.done; i += 1) step = sleepStep(step.campaign, step.run, 60, 300)
    expect(step.done).toBe(true)
    expect(currentStorm(step.campaign)?.phase).toBe('approaching')
    expect(pressingStorm(step.campaign)).not.toBeNull()
  })

  it('offers no sleep from its warning until the air is clear, not even in the sandbox', () => {
    const { leadSeconds, arriveSeconds, warnSeconds, blowSeconds } = stormTuning
    const offers = (campaign: Campaign) => sleepOffers(campaign, { roverDistance: 300, anytime: true })
    const start = run(from(), leadSeconds - arriveSeconds - warnSeconds - 1)
    expect(offers(start)).not.toEqual([])
    const warned = run(start, 2)
    expect(offers(warned)).toEqual([])
    expect(planSleep(warned, 'sunrise', 300)).toBeNull()
    const overhead = run(warned, warnSeconds + 20)
    expect(currentStorm(overhead)?.phase).toBe('overhead')
    expect(offers(overhead)).toEqual([])
    expect(offers(run(overhead, blowSeconds))).not.toEqual([])
  })
})

describe('word of gusty spells', () => {
  const tick = { dt: 0.05, drawWatts: 0, roverDistance: 300, rotorSpeed: 0, grounded: true, agl: 0 }
  const report = 'higher wind activity'

  it('goes out once, as the spell begins', () => {
    let campaign = createCampaign()
    let told = 0
    for (let t = 0; t < 40 * 60; t += tick.dt) {
      const next = stepCampaign(campaign, tick)
      if (next.noticeId !== campaign.noticeId && next.notice.includes(report)) {
        told += 1
        expect(next.logOnly).toBe(false)
        expect(gustySpell(campaign.absSeconds)).toBeNull()
        expect(gustySpell(next.absSeconds)).not.toBeNull()
      }
      campaign = next
    }
    expect(told).toBe(1)
  })
})
