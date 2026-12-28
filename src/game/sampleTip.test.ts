import { describe, expect, it } from 'vitest'
import { depositById, deposits, type Deposit } from '../config/deposits.ts'
import { sites } from '../config/sites.ts'
import { campaignFromSave, createCampaign, takeSampleNow, type Campaign } from './campaign.ts'
import { depositRemaining } from './deposits.ts'
import { tubesFilled } from './lab.ts'
import { missions, refreshAvailability, type ShutterContext } from './mission.ts'
import { sampleTip } from './sampleTip.ts'
import { saveFromCampaign } from '../state/save.ts'

const glass = depositById('flats-glass-west') as Deposit

const landedAt = (at: { x: number; z: number }): ShutterContext => ({
  x: at.x,
  z: at.z,
  yaw: 0,
  agl: 0,
  airborne: false,
  grounded: true,
  crashed: false,
  rover: { x: 0, z: 0 },
})
const box = { sampleId: 'basalt-sand', missionId: '', depositId: 'nowhere' }

describe('the tip at a resource', () => {
  const scooped: Campaign = { ...createCampaign(), owned: ['scoop-1'] }

  it('says F on a deposit exactly when F would work: landed for the scoop, hovering low too for the drill', () => {
    expect(sampleTip(scooped, landedAt(glass))).toEqual({ ready: true, tool: 'scoop', name: 'Unknown deposit' })
    expect(sampleTip({ ...scooped, analysed: ['spherule-glass'] }, landedAt(glass))?.name).toBe('Spherule glass')
    expect(takeSampleNow(scooped, landedAt(glass)).carried).toHaveLength(1)
    const hover = { ...landedAt(glass), grounded: false, airborne: true, agl: 0.4 }
    // Only landing is left: nothing to say. A missing tool still is, from the air too.
    expect(sampleTip(scooped, hover)).toBeNull()
    expect(sampleTip(createCampaign(), hover)?.ready).toBe(false)
    const vein = depositById('gate-gypsum') as Deposit
    const drilled: Campaign = { ...scooped, owned: ['scoop-1', 'sampler-1'] }
    expect(sampleTip(drilled, { ...landedAt(vein), grounded: false, airborne: true, agl: 0.4 })).toEqual({ ready: true, tool: 'drill', name: 'Unknown deposit' })
    // Too high, too far, sampled out or crashed: nothing to say.
    expect(sampleTip(scooped, { ...hover, agl: 5 })).toBeNull()
    expect(sampleTip(scooped, landedAt({ x: glass.x + glass.radius + 2, z: glass.z }))).toBeNull()
    expect(sampleTip({ ...scooped, deposits: { [glass.id]: 1 } }, landedAt(glass))).toBeNull()
    expect(sampleTip(scooped, { ...landedAt(glass), crashed: true })).toBeNull()
  })

  it('says what is missing: the tool, or room in the box', () => {
    expect(sampleTip(createCampaign(), landedAt(glass))).toEqual({
      ready: false,
      name: 'Unknown deposit',
      message: 'Needs the Sample scoop. Fit it in the workshop.',
    })
    const full = sampleTip({ ...scooped, carried: [box, box, box, box] }, landedAt(glass))
    expect(full).toMatchObject({ ready: false, message: expect.stringMatching(/Hands full/) })
  })

  it('covers a mission sample too', () => {
    const missionStates = refreshAvailability(
      missions.map((def) => ({
        id: def.id,
        status: def.id === 'basalt-sand' ? ('available' as const) : ('locked' as const),
        taken: [],
        availableAt: 0,
      })),
      missions,
      0,
      ['scoop-1'],
      0,
      [],
    ).states
    const campaign: Campaign = { ...scooped, missions: missionStates }
    expect(sampleTip(campaign, landedAt(sites['basalt-sand']))).toEqual({ ready: true, tool: 'scoop', name: 'Black sand' })
    // Any other patch of it does for the mission too, and is used up by it.
    const drift = depositById('pad-drift') as Deposit
    const taken = takeSampleNow(campaign, landedAt(drift))
    expect(taken.carried).toEqual([{ sampleId: 'basalt-sand', missionId: 'basalt-sand' }])
    expect(taken.missions.find((state) => state.id === 'basalt-sand')?.status).toBe('captured')
    expect(taken.deposits).toEqual({})
    expect(taken.missionDeposits).toEqual([drift.id])
    expect(depositRemaining(taken, drift)).toBe(false)
    expect(sampleTip({ ...taken, carried: [] }, landedAt(drift))).toBeNull()
    // Counted once, by the mission, and still gone after a save.
    expect(tubesFilled(taken)).toBe(0)
    expect(depositRemaining(campaignFromSave(JSON.parse(JSON.stringify(saveFromCampaign(taken)))), drift)).toBe(false)
    // Another material is only itself.
    expect(takeSampleNow(campaign, landedAt(glass)).carried[0]).toMatchObject({ missionId: '', depositId: glass.id })
    expect(sampleTip({ ...campaign, carried: [box, box, box, box] }, landedAt(sites['basalt-sand']))).toMatchObject({
      ready: false,
      name: 'Black sand',
      message: expect.stringMatching(/Hands full/),
    })
  })

  it("keeps the patch a mission points at in place until the mission has its sample, however much was taken", () => {
    const home = deposits.find((deposit) => deposit.site === 'basalt-sand')!
    const open = (status: 'available' | 'locked'): Campaign => ({
      ...scooped,
      deposits: { [home.id]: 1 },
      missions: createCampaign().missions.map((state) => ({ ...state, status: state.id === 'basalt-sand' ? status : 'locked' })),
    })
    expect(depositRemaining(open('locked'), home)).toBe(false)
    expect(depositRemaining(open('available'), home)).toBe(true)
    const taken = takeSampleNow(open('available'), landedAt(home))
    expect(taken.carried).toHaveLength(1)
    expect(depositRemaining(taken, home)).toBe(false)
  })
})
