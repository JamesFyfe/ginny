/** Missions that send the player to find any patch of a material: no place is given away, and any patch does. */
import { describe, expect, it } from 'vitest'
import { depositsOf, storeTuning, type Deposit } from '../config/deposits.ts'
import { terrainTuning } from '../config/tuning.ts'
import { saveFromCampaign } from '../state/save.ts'
import { campaignFromSave, createCampaign, takePhoto, takeSampleNow, type Campaign } from './campaign.ts'
import { spendDeposit } from './deposits.ts'
import { focusedSearchAreas } from './finding.ts'
import { fileDebriefs } from './debrief.ts'
import { canCollect, handOver, sampleInsight, stepLab, storeRoom } from './lab.ts'
import { scanDiscovery } from './scanner.ts'
import { missions, shotTarget, type ShutterContext } from './mission.ts'
import { terrainHeight } from './terrain.ts'

const anyPatch = missions.flatMap((def) => def.shots.flatMap((shot, index) => (shot.patch ? [{ def, shot, index }] : [])))

const on = (id: string, taken: number[] = []): Campaign => ({
  ...createCampaign(),
  owned: ['scoop-1', 'backup-cell'],
  missions: createCampaign().missions.map((state) => ({ ...state, status: state.id === id ? (taken.length > 0 ? 'active' : 'available') : 'locked', taken: state.id === id ? taken : [] })),
})
const state = (campaign: Campaign, id: string) => campaign.missions.find((item) => item.id === id)!

/** Landed `away` metres east of a patch, the camera on it. */
function landedAt(patch: Deposit, away = 3): ShutterContext {
  const x = patch.x + away
  const ground = terrainHeight(patch.x, patch.z, terrainTuning)
  const y = terrainHeight(x, patch.z, terrainTuning) + 0.3
  const length = Math.hypot(away, ground - y)
  return {
    x, z: patch.z, yaw: 0, agl: 0, airborne: false, grounded: true, crashed: false, rover: { x: 0, z: 0 },
    view: { x, y, z: patch.z, dx: -away / length, dy: (ground - y) / length, dz: 0 },
  }
}

describe('any patch of a material', () => {
  it('gives no place away: no compass or map mark, and no distance in the step or the briefing', () => {
    expect(anyPatch.map((item) => item.def.id)).toContain('basalt-sand')
    for (const { def, shot, index } of anyPatch) {
      expect(shot.site, def.id).toBeUndefined()
      expect(shotTarget(shot, { x: 0, z: 0 }), def.id).toBeNull()
      const before = def.shots.map((_, i) => i).slice(0, index)
      expect(focusedSearchAreas(def, { id: def.id, status: 'active', taken: before, availableAt: 0 }), def.id).toEqual([])
      // A mission that is only the sample gives no directions at all.
      if (def.shots.every((item) => item.patch)) expect(def.briefing, def.id).not.toMatch(/\d+ (m|km)\b/)
    }
  })

  it('uses every patch briefing as a lead, including before a required photo or reading', () => {
    for (const { def, shot } of anyPatch) {
      expect(scanDiscovery(on(def.id), shot.patch!), def.id).toBe('noticed')
    }
  })

  it('learns the mission material only when analysis finishes and remembers it after use', () => {
    const live = on('basalt-sand')
    const sand = depositsOf('basalt-sand')[0]
    const carried = takeSampleNow(live, landedAt(sand))
    expect(scanDiscovery(carried, sand.material)).toBe('noticed')
    const analysing = handOver(carried)
    expect(scanDiscovery(analysing, sand.material)).toBe('noticed')
    const complete = stepLab({ ...analysing, absSeconds: analysing.analyses[0].readyAt })
    const restored = campaignFromSave(saveFromCampaign({ ...complete, store: {} }))
    expect(scanDiscovery(restored, sand.material)).toBe('known')
  })

  it('allows independent discoveries by eye before a briefing or scanner', () => {
    const live = on('basalt-sand')
    const glass = depositsOf('spherule-glass')[0]
    const carried = takeSampleNow(live, landedAt(glass))
    expect(carried.carried[0].depositId).toBe(glass.id)
    expect(scanDiscovery(carried, glass.material)).toBe('hidden')
    expect(carried.hint).not.toMatch(/glass/i)
    const stored = stepLab(handOver(carried))
    const restored = campaignFromSave(saveFromCampaign({ ...stored, store: {} }))
    expect(scanDiscovery(restored, glass.material)).toBe('known')
  })

  it('takes the sample at any of them, and says what to look for anywhere else', () => {
    for (const patch of depositsOf('basalt-sand').slice(0, 4)) {
      const taken = takeSampleNow(on('basalt-sand'), landedAt(patch))
      expect(taken.carried, patch.id).toEqual([{ sampleId: 'basalt-sand', missionId: 'basalt-sand' }])
    }
    const nowhere = takeSampleNow(on('basalt-sand'), { ...landedAt(depositsOf('basalt-sand')[0]), x: 0, z: 0 })
    expect(nowhere.carried).toEqual([])
    expect(nowhere.hint).toBe('Black sand: No matching patch here. Look for dark drifts.')
  })

  it('counts a close picture of any pebble patch with samples left, not of bare ground', () => {
    const [first, second] = depositsOf('river-pebbles')
    const start = on('rounded-pebbles')
    for (const patch of [first, second]) expect(state(takePhoto(start, landedAt(patch)), 'rounded-pebbles').taken, patch.id).toEqual([0])
    expect(state(takePhoto(start, landedAt(first, 14)), 'rounded-pebbles').taken).toEqual([])
    const away = landedAt(first)
    expect(state(takePhoto(start, { ...away, view: { ...away.view!, dx: -away.view!.dx } }), 'rounded-pebbles').taken).toEqual([])
    expect(state(takePhoto(start, { ...away, x: 0, z: 0, view: { ...away.view!, x: 0, z: 0 } }), 'rounded-pebbles').taken).toEqual([])
    const plain = depositsOf('river-pebbles').find((patch) => !patch.site)!
    expect(state(takePhoto(spendDeposit(start, plain), landedAt(plain)), 'rounded-pebbles').taken).toEqual([])
    // Then the scoop, at a different one.
    expect(takeSampleNow(on('rounded-pebbles', [0]), landedAt(second)).carried).toHaveLength(1)
  })
})

describe('science-only discoveries', () => {
  const full = { clay: storeTuning.baseSlots }

  it('accepts a mission sample at capacity without reserving a slot or reporting a unit', () => {
    const live = { ...on('rounded-pebbles', [0]), store: full }
    const carried = takeSampleNow(live, landedAt(depositsOf('river-pebbles')[0]))
    expect(canCollect(carried)).toBe(true)
    const lab = handOver(carried)
    expect(storeRoom(lab)).toBe(0)
    expect(scanDiscovery(lab, 'river-pebbles')).toBe('noticed')
    const result = stepLab({ ...lab, absSeconds: lab.analyses[0].readyAt })
    expect(result.store).toEqual(full)
    expect(scanDiscovery(result, 'river-pebbles')).toBe('known')
    expect(state(result, 'rounded-pebbles').status).toBe('complete')
    const report = fileDebriefs(lab, result).debriefs[0]
    expect(report.materials).toEqual({})
    expect(report.analysis).toBeTruthy()
    expect(result.insight - live.insight).toBe(report.insight + sampleInsight(0))
  })

  it('takes gypsum past a blocked workshop sample and pays for repeated discoveries', () => {
    const patch = depositsOf('gypsum')[0]
    const gypsum = { sampleId: patch.material, missionId: '', depositId: patch.id }
    const clay = { sampleId: 'clay', missionId: '', depositId: depositsOf('clay')[0].id }
    const live = { ...createCampaign(), store: full, carried: [clay, gypsum], deposits: { [patch.id]: 1 } }
    expect(canCollect(live)).toBe(true)
    const result = stepLab(handOver(live))
    expect(result.carried).toEqual([clay])
    expect(canCollect(result)).toBe(false)
    expect(result.store).toEqual(full)
    expect(result.hint).not.toContain('stored')
    expect(result.insight - live.insight).toBe(sampleInsight(0))
    expect(scanDiscovery(campaignFromSave(saveFromCampaign(result)), 'gypsum')).toBe('known')
    const repeat = stepLab(handOver({ ...result, store: {}, carried: [gypsum], deposits: { [patch.id]: 3 } }))
    expect(repeat.store).toEqual({})
    expect(repeat.insight - result.insight).toBe(sampleInsight(2))
    expect(repeat.hint).toContain('Insight')
    expect(repeat.hint).not.toContain('store')
  })

  it('migrates legacy units without losing knowledge or inventing mission progress', () => {
    const old = { ...saveFromCampaign(createCampaign()), store: { gypsum: 2, 'river-pebbles': 1, clay: 1 } }
    const restored = campaignFromSave(saveFromCampaign(campaignFromSave(old)))
    expect(restored.store).toEqual({ clay: 1 })
    expect(restored.analysed).toEqual([])
    expect(scanDiscovery(restored, 'gypsum')).toBe('known')
    expect(scanDiscovery(restored, 'river-pebbles')).toBe('known')
  })
})

describe('field investigations', () => {
  it.each([
    ['hematite-nodules', 'hematite'],
    ['gypsum-veins', 'gypsum'],
    ['olivine-sand', 'olivine-sand'],
  ])('%s combines a field observation with a returned sample', (id, material) => {
    const live = { ...on(id), owned: ['scoop-1', 'sampler-1', 'spectrometer'] }
    const patch = depositsOf(material).find(d => d.site)!
    const sampleAt = landedAt(patch)
    const first = missions.find(def => def.id === id)!.shots[0]
    const site = shotTarget(first, sampleAt.rover)
    const observed = takePhoto(live, site
      ? { ...sampleAt, x: site.x, z: site.z, instruments: ['spectrometer'] }
      : sampleAt)
    expect(state(observed, id).taken).toEqual([0])
    const collected = takeSampleNow(observed, sampleAt)
    expect(state(collected, id).status).toBe('captured')
    expect(collected.carried[0]?.missionId).toBe(id)
    const lab = handOver(collected)
    const analysed = stepLab({ ...lab, absSeconds: lab.analyses[0].readyAt })
    expect(scanDiscovery(analysed, material)).toBe('known')
    expect(analysed.store[material] ?? 0).toBe(material === 'gypsum' ? 0 : 1)
  })
})
