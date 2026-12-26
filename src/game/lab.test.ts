import { describe, expect, it, vi } from 'vitest'

/*
 * Fake sample missions and equipment, added to the real content for this file
 * only, so these tests do not wait on missions.json or upgrades.json.
 */
const fake = vi.hoisted(() => {
  const landedSample = (tool: 'scoop' | 'drill') => ({ label: `Take a ${tool} sample`, site: 'rover', radius: 20, sample: tool })
  const missions = [
    {
      id: 'lab-scoop',
      title: 'Lab scoop',
      briefing: 'Scoop beside Percy.',
      objective: 'Scoop.',
      stop: 0,
      purpose: ['science'],
      shots: [landedSample('scoop')],
      sample: { id: 'lab-glass', name: 'Lab glass', minutes: 30, result: 'Impact glass from far away.' },
      insight: 20,
    },
    {
      id: 'lab-scoop-2',
      title: 'Second scoop',
      briefing: 'Scoop again.',
      objective: 'Scoop.',
      stop: 0,
      purpose: ['science'],
      shots: [landedSample('scoop')],
      sample: { id: 'lab-sand', name: 'Lab sand', minutes: 10, result: 'Basaltic sand.' },
      insight: 10,
    },
    {
      id: 'lab-drill',
      title: 'Lab drill',
      briefing: 'Drill beside Percy.',
      objective: 'Drill.',
      stop: 0,
      purpose: ['science'],
      shots: [landedSample('drill')],
      sample: { id: 'lab-core', name: 'Lab core', minutes: 60, result: 'Mudstone with clay.' },
      insight: 30,
    },
    {
      id: 'lab-photo-sample',
      title: 'Photo and sample',
      briefing: 'Photograph, then scoop.',
      objective: 'Both.',
      stop: 0,
      purpose: ['science'],
      ordered: true,
      shots: [
        { label: 'Photograph it', site: 'rover', radius: 20, landed: true, bytes: 2000 },
        landedSample('scoop'),
      ],
      sample: { id: 'lab-mud', name: 'Lab mud', minutes: 10, result: 'Fine mud.' },
      insight: 15,
    },
    {
      id: 'lab-follow',
      title: 'Lab follow-up',
      briefing: 'Opens with the glass result.',
      objective: 'Any picture.',
      stop: 0,
      purpose: ['science'],
      requires: ['lab-scoop'],
      shots: [{ label: 'Any picture', bytes: 1000 }],
      insight: 5,
    },
  ]
  const upgrades = [
    { id: 'lab-sampler', name: 'Lab sampler', part: 'scoop', description: 'Drill.', cost: 0, stop: 0, installMinutes: 1, effects: { drill: 1, carryCapacity: 2 } },
    { id: 'lab-light', name: 'Lab light', part: 'flashlight', description: 'Light.', cost: 0, stop: 0, installMinutes: 1, effects: { landingLight: 1 } },
    { id: 'lab-camera', name: 'Lab camera', part: 'camera', description: 'Zoom.', cost: 0, stop: 0, installMinutes: 1, effects: { maxZoom: 3 } },
  ]
  const messages = [{ id: 'lab-message', on: { kind: 'mission-complete', id: 'lab-scoop' }, text: 'The team is thrilled with the glass.' }]
  return { missions, upgrades, messages }
})

vi.mock('../content/missions.json', async (importOriginal) => {
  const actual = (await importOriginal()) as { default: unknown[] }
  return { default: [...actual.default, ...fake.missions] }
})
vi.mock('../content/upgrades.json', async (importOriginal) => {
  const actual = (await importOriginal()) as { default: unknown[] }
  return { default: [...actual.default, ...fake.upgrades] }
})
vi.mock('../content/messages.json', () => ({ default: fake.messages }))

import { timeTuning } from '../config/time.ts'
import { campaignFromSave, cloneCampaign, createCampaign, equipContext, handOverNow, lightShining, planSleep, sleepStep, stepCampaign, takePhoto, takeSampleNow, toggleLight, waitSeconds, wakeFromSleep, type Campaign } from './campaign.ts'
import { depositById, depositsOf, storeTuning } from '../config/deposits.ts'
import { depositRemaining } from './deposits.ts'
import {
  analysisEtaSeconds,
  analysisLines,
  discardMaterial,
  formatLabTime,
  freeSlots,
  handOver,
  materialFound,
  sampleBoxLine,
  sampleStage,
  storeRoom,
  storeUnits,
  takeSample,
  tubesFilled,
} from './lab.ts'
import { lockReasons, missionById, missions, type ShutterContext } from './mission.ts'
import { roverPose } from './rover.ts'
import { marsHourSeconds } from './time.ts'
import { zoomReachScale } from './zoom.ts'
import { saveFromCampaign } from '../state/save.ts'
import { missionTuning } from '../config/campaign.ts'

const hour = marsHourSeconds(timeTuning)
const def = (id: string) => missionById(missions, id)!
const status = (campaign: Campaign, id: string) => campaign.missions.find((m) => m.id === id)?.status

/** Landed 3 m from Percy, rotors stopped. */
function landed(campaign: Campaign, overrides: Partial<ShutterContext> = {}): ShutterContext {
  const rover = roverPose(campaign.rover)
  return { x: rover.x + 3, z: rover.z, yaw: 0, agl: 0, airborne: false, grounded: true, crashed: false, rover, ...overrides }
}

/** Focus `id`, put that fake on the board, and take the other fakes off so a press cannot fall through to them. */
function focusOn(campaign: Campaign, id: string): Campaign {
  const fakeIds = fake.missions.map((m) => m.id)
  const missions = campaign.missions.map((m) => {
    if (m.id === id && m.status === 'locked') return { ...m, status: 'available' as const, availableAt: campaign.absSeconds }
    if (m.id !== id && fakeIds.includes(m.id) && (m.status === 'available' || m.status === 'active')) {
      return { ...m, status: 'locked' as const }
    }
    return m
  })
  return { ...campaign, missions, focus: id }
}

/** Puts a fake mission back on the board (focusOn took it off). */
function reopen(campaign: Campaign, id: string): Campaign {
  return { ...campaign, missions: campaign.missions.map((m) => (m.id === id && m.status === 'locked' ? { ...m, status: 'available' as const } : m)) }
}

/** On Percy's pad, landed, rotors stopped, for one tick. */
const besidePercy = { dt: 0.1, drawWatts: 0, roverDistance: 3, grounded: true, onPad: true, rotorSpeed: 0 }

/** A new campaign with the Sample scoop fitted. */
const withScoop = (owned: string[] = []) => ({ ...createCampaign(), owned: ['scoop-1', ...owned] })

/** F, landed at the site. */
function sample(campaign: Campaign, ctx: ShutterContext = landed(campaign)): Campaign {
  return takeSampleNow(campaign, ctx)
}

function scooped(id = 'lab-scoop', start = withScoop()): Campaign {
  return sample(focusOn(start, id))
}

/** A sample from a deposit, in the box: no mission wants it, so it is stored without an analysis. */
const clay = { sampleId: 'clay', missionId: '', depositId: depositsOf('clay')[0].id }

/** On Percy's pad with the rotors stopped: the arm takes the samples. */
const handed = (campaign: Campaign) => handOverNow(campaign, true, true)

describe('taking samples', () => {
  it('scoops a sample with F once the scoop is fitted: carried, no file, mission waits', () => {
    const bare = focusOn(createCampaign(), 'lab-scoop')
    const refused = sample(bare)
    expect(refused.carried).toHaveLength(0)
    expect(refused.hint).toMatch(/^Lab scoop: Needs the Sample scoop/)
    // P takes no sample.
    const scoopable = focusOn(withScoop(), 'lab-scoop')
    expect(takePhoto(scoopable, landed(scoopable)).carried).toHaveLength(0)
    const c = scooped()
    expect(c.carried).toEqual([{ sampleId: 'lab-glass', missionId: 'lab-scoop' }])
    expect(c.files).toHaveLength(0)
    expect(c.outbound).toHaveLength(0)
    expect(status(c, 'lab-scoop')).toBe('captured')
    expect(sampleStage(c, def('lab-scoop'))).toBe('carried')
    expect(sampleBoxLine(c)).toBe('Sample box: Lab glass (1/1)')
  })

  it('needs the drill sampler for a drill sample', () => {
    const start = focusOn(withScoop(), 'lab-drill')
    const refused = sample(start)
    expect(refused.carried).toHaveLength(0)
    expect(refused.hint).toMatch(/^Lab drill: Needs the drill/)
    const equipped = { ...start, owned: ['lab-sampler'] }
    const drilled = sample(equipped)
    expect(drilled.carried.map((item) => item.sampleId)).toEqual(['lab-core'])
  })

  it('carries one sample, two with the sampler', () => {
    const one = scooped()
    expect(freeSlots(one)).toBe(0)
    const full = sample(focusOn(reopen(one, 'lab-scoop-2'), 'lab-scoop-2'))
    expect(full.carried).toHaveLength(1)
    expect(full.hint).toMatch(/Hands full: land on Percy's pad/)

    const roomy = scooped('lab-scoop', withScoop(['lab-sampler']))
    expect(freeSlots(roomy)).toBe(1)
    const both = sample(focusOn(reopen(roomy, 'lab-scoop-2'), 'lab-scoop-2'))
    expect(both.carried.map((item) => item.sampleId)).toEqual(['lab-glass', 'lab-sand'])
    expect(sampleBoxLine(both)).toBe('Sample box: Lab glass, Lab sand (2/2)')
  })

  it('takes a mission sample only once', () => {
    const c = scooped()
    expect(takeSample(c, def('lab-scoop'), 0)).toBe(c)
  })

  it('scoops only on the ground, inside the circle', () => {
    const start = focusOn(withScoop(), 'lab-scoop')
    const hover = sample(start, landed(start, { airborne: true, grounded: false, agl: missionTuning.sampleReachAgl - 0.1 }))
    expect(hover.carried).toHaveLength(0)
    expect(hover.hint).toMatch(/Land to use the scoop/)
    expect(sample(start, landed(start)).carried).toHaveLength(1)
    const rover = roverPose(start.rover)
    const far = sample(start, landed(start, { x: rover.x + 50 }))
    expect(far.carried).toHaveLength(0)
    expect(far.hint).toMatch(/get within 20 m/)
  })

  it('drills from a low hover too, within the arm reach, but not from higher up', () => {
    const start = focusOn(withScoop(['lab-sampler']), 'lab-drill')
    const air = sample(start, landed(start, { airborne: true, grounded: false, agl: 5 }))
    expect(air.carried).toHaveLength(0)
    expect(air.hint).toMatch(/Too high for the arm: 5.0 m. Land, or hover under/)
    const low = sample(start, landed(start, { airborne: true, grounded: false, agl: missionTuning.sampleReachAgl - 0.1 }))
    expect(low.carried).toHaveLength(1)
  })
})

describe('hand-over and analysis', () => {
  it("hands every carried sample over on Percy's pad, only with the rotors stopped", () => {
    const c = scooped()
    // Parked on the pad with the rotors stopped: Percy takes the sample with no key press.
    const auto = stepCampaign(c, besidePercy)
    expect(auto.carried).toHaveLength(0)
    expect(auto.analyses).toHaveLength(1)
    const spinning = stepCampaign(c, { ...besidePercy, rotorSpeed: 0.4 })
    expect(spinning.carried).toHaveLength(1)
    const spinningNow = handOverNow(c, true, false)
    expect(spinningNow.carried).toHaveLength(1)
    expect(spinningNow.hint).toMatch(/Stop the rotors first/)
    // Landed on the ground beside Percy is not enough.
    const offPad = stepCampaign(c, { ...besidePercy, onPad: false })
    expect(offPad.carried).toHaveLength(1)
    const ground = handOverNow(c, false, true)
    expect(ground.carried).toHaveLength(1)
    expect(ground.hint).toMatch(/Land on Percy's pad/)
    const given = handed(c)
    expect(given.carried).toHaveLength(0)
    expect(given.analyses).toHaveLength(1)
    // A hint, not a logged update: the hand-over itself is not news.
    expect(given.hint).toBe('Percy has the lab glass: analysis about 12 min.')
    expect(given.noticeId).toBe(c.noticeId)
    expect(sampleStage(given, def('lab-scoop'))).toBe('analysing')
    expect(tubesFilled(given)).toBe(1)
  })

  it('stores a sample from outside a mission at once, with no analysis, and pays for it', () => {
    const given = stepCampaign({ ...withScoop(), carried: [clay] }, besidePercy)
    expect(given.carried).toEqual([])
    expect(given.analyses).toEqual([])
    expect(given.store).toEqual({ clay: 1 })
    expect(given.insight).toBe(10)
    expect(given.notice).toMatch(/First clay sample\. Insight \+10/)
    expect(given.hint).toBe('Percy has stored the clay.')
    expect(tubesFilled({ ...given, deposits: { [clay.depositId]: 1 } })).toBe(1)
  })

  it("handed both at once, analyses only the mission's", () => {
    const c = scooped('lab-scoop', withScoop(['lab-sampler']))
    const given = handed({ ...c, carried: [...c.carried, clay] })
    expect(given.store).toEqual({ clay: 1 })
    expect(given.analyses.map((item) => item.sampleId)).toEqual(['lab-glass'])
    expect(status(given, 'lab-scoop')).toBe('captured')
    expect(given.hint).toBe('Percy has stored the clay. Percy has the lab glass: analysis about 12 min.')
    const back = waitSeconds(given, analysisEtaSeconds(given)! + 1, 3)
    expect(back.store).toEqual({ clay: 1, 'lab-glass': 1 })
    expect(status(back, 'lab-scoop')).toBe('complete')
  })

  it('stores a deposit sample that an older save left in the lab', () => {
    const c = withScoop()
    const after = stepCampaign({ ...c, analyses: [{ ...clay, startedAt: c.absSeconds, readyAt: c.absSeconds + 1e5 }] }, besidePercy)
    expect(after.analyses).toEqual([])
    expect(after.store).toEqual({ clay: 1 })
  })

  it("runs every mission sample's analysis for 25 real seconds", () => {
    const start = withScoop(['lab-sampler'])
    let c = sample(focusOn(start, 'lab-drill'))
    c = sample(focusOn(reopen(c, 'lab-scoop-2'), 'lab-scoop-2'))
    const given = handOver(c)
    const core = given.analyses.find((item) => item.sampleId === 'lab-core')!
    const sand = given.analyses.find((item) => item.sampleId === 'lab-sand')!
    const duration = missionTuning.analysisRealSeconds * timeTuning.clockRate
    expect(core.readyAt - c.absSeconds).toBeCloseTo(duration)
    expect(sand.readyAt - c.absSeconds).toBeCloseTo(duration)
    expect(analysisEtaSeconds(given)).toBeCloseTo(duration)
    expect(analysisLines(given)).toEqual(['Percy: analysing Lab core, 12 min', 'Percy: analysing Lab sand, 12 min'])
    expect(given.hint).toMatch(/lab core and the lab sand/)
  })

  it('completes and pays only when the result returns, then opens the follow-up', () => {
    const given = handed(scooped())
    const eta = analysisEtaSeconds(given)!
    const before = waitSeconds(given, eta - 30, 3)
    expect(status(before, 'lab-scoop')).toBe('captured')
    expect(before.insight).toBe(0)
    expect(before.analysed).toEqual([])
    expect(before.store).toEqual({})
    expect(status(before, 'lab-follow')).toBe('locked')

    const after = waitSeconds(before, 60, 3)
    expect(status(after, 'lab-scoop')).toBe('complete')
    // The mission's 20, and 10 for the first sample of its material.
    expect(after.insight).toBe(30)
    expect(after.analysed).toEqual(['lab-glass'])
    // One unit of its material (the fixture's material is its id) goes into the store.
    expect(after.store).toEqual({ 'lab-glass': 1 })
    expect(after.analyses).toEqual([])
    // The result unblocks the follow-up. One chain mission sits on the board, so an earlier
    // unlocked mission may take that slot first.
    expect(lockReasons(def('lab-follow'), after.missions, after.rover.stop, after.owned, after.finds)).toEqual([])
    // The toast carries the award; the result waits on the message card until closed.
    expect(after.notice).toMatch(/Lab scoop complete\. Insight \+20\.$/)
    expect(after.notice).not.toMatch(/Impact glass/)
    expect(after.messages.find((m) => m.id === 'analysis-lab-glass')).toMatchObject({
      read: false,
      text: 'Analysis back: Lab glass. Impact glass from far away.',
    })
    expect(after.messages.some((m) => m.id === 'lab-message')).toBe(true)
  })

  it('a stepCampaign tick shows the award, with the result and the team message on the card', () => {
    const given = handed(scooped())
    const ready = { ...given, absSeconds: given.analyses[0].readyAt + 1 }
    const after = stepCampaign(ready, besidePercy)
    expect(after.notice).toMatch(/Lab scoop complete/)
    expect(after.messages.map((m) => m.id)).toEqual(['analysis-lab-glass', 'lab-message'])
  })

  it('waits for the files too: a result back before the photo is sent pays on delivery', () => {
    const start = focusOn(withScoop(), 'lab-photo-sample')
    let c = takePhoto(start, landed(start))
    c = sample(c)
    expect(c.carried).toHaveLength(1)
    expect(c.outbound).toHaveLength(1)
    c = handOver(c)
    // Out of radio range while the lab works.
    c = waitSeconds(c, analysisEtaSeconds(c)! + 60, 1e6)
    expect(c.analysed).toEqual(['lab-mud'])
    expect(status(c, 'lab-photo-sample')).toBe('captured')
    // The first sample of a material pays as it is analysed; the mission waits for its photo.
    expect(c.insight).toBe(10)
    c = waitSeconds(c, 600, 3)
    expect(status(c, 'lab-photo-sample')).toBe('complete')
    expect(c.insight).toBe(25)
  })

  it('sleeping until the analysis is done wakes right after the result and pays', () => {
    let c = handed(scooped())
    const readyAt = c.analyses[0].readyAt
    let run = planSleep(c, 'analysis', 3)!
    expect(run.seconds).toBeCloseTo(readyAt - c.absSeconds + 1)
    let done = false
    for (let i = 0; i < 1000 && !done; i += 1) {
      const step = sleepStep(c, run, 600, 3)
      c = step.campaign
      run = step.run
      done = step.done
    }
    expect(done).toBe(true)
    c = wakeFromSleep(c, run, 3)
    expect(c.absSeconds - readyAt).toBeGreaterThanOrEqual(0)
    expect(c.absSeconds - readyAt).toBeLessThanOrEqual(1.01)
    expect(status(c, 'lab-scoop')).toBe('complete')
    expect(c.insight).toBe(30)
    expect(c.notice).toMatch(/Lab scoop complete/)
    expect(planSleep(c, 'analysis', 3)).toBeNull()
  })

  it('formats lab time in Mars hours', () => {
    expect(formatLabTime(2 * hour)).toBe('2 h')
    expect(formatLabTime(1.5 * hour)).toBe('1.5 h')
    // Short waits too: an analysis reads in game time, never real seconds.
    expect(formatLabTime(missionTuning.analysisRealSeconds * timeTuning.clockRate)).toBe('12 min')
    expect(formatLabTime(1)).toBe('1 min')
  })
})

describe('equipment', () => {
  it('switches the landing light only when fitted', () => {
    const bare = toggleLight(createCampaign())
    expect(bare.lightOn).toBe(false)
    expect(bare.hint).toMatch(/No landing light/)
    const fitted = toggleLight({ ...createCampaign(), owned: ['lab-light'] })
    expect(lightShining(fitted)).toBe(true)
    expect(lightShining({ ...fitted, owned: [] })).toBe(false)
  })

  it('fills the shutter context from the campaign, including the zoom, capped by the camera', () => {
    const c = { ...createCampaign(), owned: ['lab-sampler', 'lab-camera'] }
    expect(equipContext(createCampaign(), landed(c)).tools).toEqual([])
    const ctx = equipContext(c, landed(c))
    expect(ctx.tools).toEqual(['scoop', 'drill'])
    expect(ctx.freeSlots).toBe(2)
    expect(ctx.radiusScale).toBe(1)
    expect(ctx.sunElevation).toBeGreaterThan(0)
    const view = { x: 0, y: 0, z: 0, dx: 0, dy: 0, dz: -1, zoom: 8 }
    // The lab camera tops out at 3×; the stock one does not zoom.
    expect(equipContext(c, landed(c, { view })).radiusScale).toBeCloseTo(zoomReachScale(3))
    expect(equipContext(createCampaign(), landed(c, { view })).radiusScale).toBe(1)
  })
})

describe('save round trip', () => {
  it('keeps carried samples, analyses, the store, deposits, finds, messages and the light', () => {
    let c = handed(scooped('lab-scoop', withScoop(['lab-sampler', 'lab-light'])))
    c = sample(focusOn(reopen(c, 'lab-scoop-2'), 'lab-scoop-2'))
    c = {
      ...c,
      analysed: ['spare-sample'],
      store: { clay: 2 },
      deposits: { 'quarry-nodules': 1 },
      depositsAnalysed: ['quarry-nodules'],
      finds: ['pebbles'],
      messages: [{ id: 'm1', text: 'Hello', at: c.absSeconds, read: false }],
      lightOn: true,
    }
    const restored = campaignFromSave(JSON.parse(JSON.stringify(saveFromCampaign(c))))
    expect(restored.carried).toEqual(c.carried)
    expect(restored.analyses).toEqual(c.analyses)
    expect(restored.analysed).toEqual(['spare-sample'])
    expect(restored.store).toEqual({ clay: 2 })
    expect(restored.deposits).toEqual({ 'quarry-nodules': 1 })
    expect(restored.depositsAnalysed).toEqual(['quarry-nodules'])
    expect(restored.finds).toEqual(['pebbles'])
    expect(restored.messages).toEqual(c.messages)
    expect(restored.lightOn).toBe(true)
    expect(cloneCampaign(restored).carried).toEqual(c.carried)
  })
})

describe("Percy's store", () => {
  it('refuses a hand-over that would not fit, and takes it once there is room', () => {
    const c = scooped()
    const full = { ...c, store: { clay: storeTuning.baseSlots } }
    const refused = handOverNow(full, true, true)
    expect(refused.carried).toHaveLength(1)
    expect(refused.analyses).toHaveLength(0)
    expect(refused.hint).toMatch(new RegExp(`store is full \\(${storeTuning.baseSlots}/${storeTuning.baseSlots}\\)`))
    const again = stepCampaign(refused, besidePercy)
    expect(again.carried).toHaveLength(1)
    expect(again.hintId).toBe(refused.hintId)
    const room = discardMaterial(full, 'clay')
    expect(room.store).toEqual({ clay: storeTuning.baseSlots - 1 })
    expect(handOverNow(room, true, true).analyses).toHaveLength(1)
    expect(stepCampaign(room, besidePercy).analyses).toHaveLength(1)
  })

  it('takes only what fits, keeps the hand-over notice and retries the rest after a discard', () => {
    const box = scooped('lab-scoop', withScoop(['lab-sampler']))
    const both = sample(focusOn(box, 'lab-scoop-2'))
    const first = stepCampaign({ ...both, store: { clay: storeTuning.baseSlots - 1 } }, besidePercy)
    expect(first.carried.map(item => item.sampleId)).toEqual(['lab-sand'])
    expect(first.analyses.map(item => item.sampleId)).toEqual(['lab-glass'])
    expect(first.hint).toContain('Percy has the lab glass')
    expect(first.hint).toContain(`store is full (${storeTuning.baseSlots}/${storeTuning.baseSlots})`)
    const retry = stepCampaign(first, besidePercy)
    expect(retry.hintId).toBe(first.hintId)
    const second = stepCampaign(discardMaterial(retry, 'clay'), besidePercy)
    expect(second.carried).toEqual([])
    expect(second.analyses.map(item => item.sampleId)).toEqual(['lab-glass', 'lab-sand'])
    expect(storeRoom(second)).toBe(0)
  })

  it('keeps room for samples still in the lab', () => {
    const c = { ...scooped(), store: { clay: storeTuning.baseSlots - 1 } }
    const given = handed(c)
    expect(storeRoom(given)).toBe(0)
    expect(storeUnits(given)).toBe(storeTuning.baseSlots - 1)
  })

  it('discards nothing it does not hold', () => {
    const c = createCampaign()
    expect(discardMaterial(c, 'clay')).toBe(c)
  })
})

describe('deposits', () => {
  const nodules = depositById('quarry-nodules')!
  const atDeposit = (campaign: Campaign, overrides: Partial<ShutterContext> = {}): ShutterContext => ({
    ...landed(campaign),
    x: nodules.x + 1,
    z: nodules.z,
    ...overrides,
  })

  it('samples a deposit with F, with no mission, and says why not when it cannot', () => {
    const bare = createCampaign()
    expect(takeSampleNow(bare, atDeposit(bare)).hint).toMatch(/Crater floor nodules: Needs the Sample scoop/)
    const c = withScoop()
    expect(takeSampleNow(c, atDeposit(c, { grounded: false, airborne: true, agl: 0.3 })).hint).toMatch(/Land to use the scoop/)
    expect(takeSampleNow(c, atDeposit(c, { x: nodules.x + 8 })).hint).toMatch(/get within 4 m/)
    const taken = takeSampleNow(c, atDeposit(c))
    expect(taken.carried).toEqual([{ sampleId: 'hematite', missionId: '', depositId: 'quarry-nodules' }])
    expect(taken.deposits).toEqual({ 'quarry-nodules': 1 })
    expect(sampleBoxLine(taken)).toBe('Sample box: Hematite nodules (1/1)')
    // Hands full: one sample at a time with the scoop alone.
    const next = depositById('quarry-nodules-south')!
    expect(takeSampleNow(taken, atDeposit(taken, { x: next.x, z: next.z })).hint).toMatch(/Hands full/)
  })

  it('needs the drill for rock and ice', () => {
    const ice = depositById('tube-ice')!
    const c = withScoop()
    const ctx = { ...landed(c), x: ice.x, z: ice.z }
    expect(takeSampleNow(c, ctx).hint).toMatch(/Needs the drill/)
    expect(takeSampleNow(withScoop(['lab-sampler']), ctx).carried).toHaveLength(1)
  })

  it('drills a deposit from a low hover', () => {
    const ice = depositById('tube-ice')!
    const c = withScoop(['lab-sampler'])
    const ctx = { ...landed(c), x: ice.x, z: ice.z, grounded: false, airborne: true }
    expect(takeSampleNow(c, { ...ctx, agl: 0.3 }).carried).toHaveLength(1)
    expect(takeSampleNow(c, { ...ctx, agl: 3 }).hint).toMatch(/Too high/)
  })

  it('pays Insight by how many of a material came before: 10, then 5 each, whichever deposit', () => {
    let c = withScoop()
    const earned: number[] = []
    for (const id of ['quarry-nodules', 'quarry-nodules-south', 'crater-nodules-east', 'crater-nodules-west']) {
      const at = depositById(id)!
      const before = c.insight
      c = takeSampleNow(c, { ...landed(c), x: at.x, z: at.z })
      // Nothing until Percy has it.
      expect(c.insight).toBe(before)
      c = waitSeconds(handOver(c), hour, 3)
      earned.push(c.insight - before)
      if (earned.length === 1) expect(c.notice).toMatch(/First hematite nodules sample\. Insight \+10/)
      if (earned.length === 3) expect(c.hint).toMatch(/Hematite nodules, Insight \+5/)
    }
    expect(earned).toEqual([10, 5, 5, 5])
    expect(c.store).toEqual({ hematite: 4 })
    expect(c.depositsAnalysed).toEqual(['quarry-nodules', 'quarry-nodules-south', 'crater-nodules-east', 'crater-nodules-west'])
    expect(tubesFilled(c)).toBe(4)
    expect(materialFound(c, 'hematite')).toBe(true)
    expect(materialFound(c, 'ice')).toBe(false)
    // Another material starts over.
    const clay = depositById('quarry-clay')!
    const before = c.insight
    c = waitSeconds(handOver(takeSampleNow(c, { ...landed(c), x: clay.x, z: clay.z })), hour, 3)
    expect(c.insight - before).toBe(10)
  })

  it('counts two of a material coming back together in turn', () => {
    const one = { sampleId: 'hematite', missionId: '', depositId: 'quarry-nodules' }
    const start = { ...withScoop(), deposits: { 'quarry-nodules': 2 }, carried: [one, one] }
    expect(waitSeconds(handOver(start), hour, 3).insight).toBe(15)
  })

  it('gives each deposit one sample', () => {
    const c = { ...withScoop(), deposits: { 'quarry-nodules': 1 } }
    expect(depositRemaining(c, nodules)).toBe(false)
    expect(takeSampleNow(c, atDeposit(c)).hint).toMatch(/Already sampled/)
  })
})
