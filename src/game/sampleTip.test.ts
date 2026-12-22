import { describe, expect, it } from 'vitest'
import { depositById, type Deposit } from '../config/deposits.ts'
import { sites } from '../config/sites.ts'
import { createCampaign, takeSampleNow, type Campaign } from './campaign.ts'
import { missions, refreshAvailability, type ShutterContext } from './mission.ts'
import { sampleTip } from './sampleTip.ts'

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

  it('says F on a deposit, landed or hovering low, exactly when F would work', () => {
    expect(sampleTip(scooped, landedAt(glass))).toEqual({ ready: true, tool: 'scoop', name: 'Spherule glass' })
    expect(takeSampleNow(scooped, landedAt(glass)).carried).toHaveLength(1)
    const hover = { ...landedAt(glass), grounded: false, airborne: true, agl: 0.4 }
    expect(sampleTip(scooped, hover)).toMatchObject({ ready: true })
    // Too high, too far, sampled out or crashed: nothing to say.
    expect(sampleTip(scooped, { ...hover, agl: 5 })).toBeNull()
    expect(sampleTip(scooped, landedAt({ x: glass.x + glass.radius + 2, z: glass.z }))).toBeNull()
    expect(sampleTip({ ...scooped, deposits: { [glass.id]: glass.uses } }, landedAt(glass))).toBeNull()
    expect(sampleTip(scooped, { ...landedAt(glass), crashed: true })).toBeNull()
  })

  it('says what is missing: the tool, or room in the box', () => {
    expect(sampleTip(createCampaign(), landedAt(glass))).toEqual({
      ready: false,
      name: 'Spherule glass',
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
    expect(sampleTip(campaign, landedAt(sites['basalt-sand']))).toEqual({ ready: true, tool: 'scoop', name: 'Basalt sand' })
    expect(sampleTip({ ...campaign, carried: [box, box, box, box] }, landedAt(sites['basalt-sand']))).toMatchObject({
      ready: false,
      name: 'Basalt sand',
      message: expect.stringMatching(/Hands full/),
    })
  })
})
