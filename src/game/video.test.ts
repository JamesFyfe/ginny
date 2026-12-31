import { describe, expect, it } from 'vitest'
import { videoTuning } from '../config/video.ts'
import { saveFromCampaign } from '../state/save.ts'
import { filmFrom, filmTick } from '../test/work.ts'
import { campaignFromSave, createCampaign, stepCampaign, takePhoto, type Campaign } from './campaign.ts'
import { missionById, missions, type MissionDef, type ShutterContext } from './mission.ts'
import { currentHold, roverRoute } from './rover.ts'
import { takesSavedPhoto } from './savedPhoto.ts'
import { filmHeld, holdStep, takeOver } from './video.ts'

const percyStair = missionById(missions, 'percy-on-the-ramp')!
const stuckStair = missionById(missions, 'stuck-on-the-ramp')!

/** `def` on the board with everything before it done, Percy where it waits for the camera, by day. */
function filming(def: MissionDef): Campaign {
  const fresh = createCampaign()
  const at = missions.indexOf(percyStair)
  const states = fresh.missions.map((state, i) => ({
    ...state,
    status: state.id === def.id ? ('available' as const) : i < at ? ('complete' as const) : ('locked' as const),
    availableAt: state.id === def.id ? 0 : state.availableAt,
  }))
  const onRamp = states.map((state) => (state.id === percyStair.id ? { ...state, status: 'available' as const } : state))
  const distance = currentHold(onRamp).waitAt!
  return { ...fresh, missions: states, rover: { stop: 6, distance }, landed: false, finds: [...def.finds] }
}

const away = (ctx: ShutterContext): ShutterContext => ({ ...ctx, view: { ...ctx.view!, dx: -ctx.view!.dx, dz: -ctx.view!.dz } })

function run(campaign: Campaign, seconds: number, how: { look?: boolean; recording?: boolean } = {}): Campaign {
  let next = campaign
  for (let t = 0; t < seconds - 1e-6; t += 0.1) {
    const ctx = filmFrom(next, percyStair.shots[0])
    next = filmTick(next, how.look === false ? away(ctx) : ctx, 0.1, how.recording ?? true)
  }
  return next
}

const held = (campaign: Campaign) => filmHeld(campaign, percyStair.id, 0)
const stateOf = (campaign: Campaign, id: string) => campaign.missions.find((state) => state.id === id)!

describe('holding the subject', () => {
  it('forgives a short slip and starts again after a long one', () => {
    let count = { held: 3, slipped: 0 }
    count = holdStep(count.held, count.slipped, false, 0.4)
    expect(count.held).toBe(3)
    count = holdStep(count.held, count.slipped, true, 0.1)
    expect(count).toEqual({ held: 3.1, slipped: 0 })
    count = holdStep(count.held, count.slipped, false, 0.4)
    count = holdStep(count.held, count.slipped, false, 0.2)
    expect(count).toEqual({ held: 0, slipped: 0 })
  })

  it('ends a take on its own', () => {
    expect(takeOver(videoTuning.maxSeconds - 0.1)).toBe(false)
    expect(takeOver(videoTuning.maxSeconds)).toBe(true)
  })

  it('leaves room in one take for every clip a mission asks for', () => {
    for (const def of missions) {
      for (const shot of def.shots) {
        if (shot.work?.kind === 'film') expect(shot.work.seconds * 2, def.id).toBeLessThan(videoTuning.maxSeconds)
      }
    }
  })
})

describe('a clip of Percy on the ramp', () => {
  it('files itself once Percy has been held for its 8 s, and the camera may run on', () => {
    const start = filming(percyStair)
    const nearly = run(start, 7.5)
    expect(held(nearly)).toBeCloseTo(7.5, 1)
    expect(stateOf(nearly, percyStair.id).status).toBe('available')
    const done = run(nearly, 1)
    expect(stateOf(done, percyStair.id).status).toBe('captured')
    expect(done.files.map((file) => file.id)).toContain('clip-percy-on-the-ramp-0')
    expect(done.files.find((file) => file.id === 'clip-percy-on-the-ramp-0')!.bytes).toBeGreaterThan(0)
    expect(held(done)).toBe(0)
    expect(run(done, 2).files).toHaveLength(done.files.length)
  })

  it('has Percy driving while the camera runs, and waiting while it does not', () => {
    const start = filming(percyStair)
    expect(run(start, 5, { recording: false }).rover.distance).toBe(start.rover.distance)
    const filmed = run(start, 5)
    expect(filmed.rover.distance).toBeGreaterThan(start.rover.distance + 2)
    const stopped = run(filmed, 5, { recording: false })
    expect(stopped.rover.distance).toBe(filmed.rover.distance)
  })

  it('belongs to one take: stopping loses the count', () => {
    const half = run(filming(percyStair), 5)
    const stopped = run(half, 0.1, { recording: false })
    expect(held(stopped)).toBe(0)
    expect(held(run(stopped, 4))).toBeCloseTo(4, 1)
  })

  it('keeps the count through a short look away, not a long one', () => {
    const half = run(filming(percyStair), 4)
    expect(held(run(half, 0.4, { look: false }))).toBeCloseTo(4, 1)
    expect(held(run(run(half, 0.4, { look: false }), 1))).toBeCloseTo(5, 1)
    expect(held(run(half, 0.8, { look: false }))).toBe(0)
  })

  it('can still be filmed where an older save left Percy: at the loose rock, stuck', () => {
    const fresh = filming(percyStair)
    const site = currentHold(fresh.missions, roverRoute, true).waitAt!
    const old = { ...fresh, rover: { stop: 6, distance: site, stuck: 'stuck-stair' } }
    expect(stateOf(run(old, 9), percyStair.id).status).toBe('captured')
  })

  it('never counts a still, new or saved', () => {
    const start = filming(percyStair)
    const shot = takePhoto(start, filmFrom(start, percyStair.shots[0]), 'still')
    expect(stateOf(shot, percyStair.id).taken).toEqual([])
    expect(shot.photos?.map((photo) => photo.id)).toEqual(['still'])
    for (const def of missions) for (const item of def.shots) if (item.work) expect(takesSavedPhoto(item), def.id).toBe(false)
  })

  it('starts a loaded save with no take under way', () => {
    const half = run(filming(percyStair), 5)
    const loaded = campaignFromSave(saveFromCampaign(half))
    expect(held(run(loaded, 0.1, { recording: false }))).toBe(0)
  })
})

describe('older saves part way through a mission that gained a clip', () => {
  it('keep what was taken, whichever step it was', () => {
    const fresh = filming(stuckStair)
    const states = fresh.missions.map((state) => (state.id === stuckStair.id ? { ...state, status: 'active' as const, taken: [0] } : state))
    const loaded = campaignFromSave(saveFromCampaign({ ...fresh, absSeconds: 10, missions: states }))
    expect(stateOf(loaded, stuckStair.id)).toMatchObject({ status: 'active', taken: [0] })
  })

  it('finish the dust devil with the photo it used to ask for', () => {
    const def = missionById(missions, 'dust-devil')!
    const fresh = filming(def)
    const old: Campaign = {
      ...fresh,
      files: [{ id: 'photo-dust-devil-0', missionId: def.id, bytes: 2_500_000, agl: 10 }],
      missions: fresh.missions.map((state) => (state.id === def.id ? { ...state, status: 'active' as const, taken: [0] } : state)),
    }
    let next = campaignFromSave(saveFromCampaign(old))
    for (let i = 0; i < 600 && stateOf(next, def.id).status !== 'complete'; i += 1) {
      next = stepCampaign(next, { dt: 1, drawWatts: 0, roverDistance: 5, airborne: false, grounded: true })
    }
    expect(stateOf(next, def.id).status).toBe('complete')
  })
})
