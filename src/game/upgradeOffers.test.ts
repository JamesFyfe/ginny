import { describe, expect, it } from 'vitest'
import { depositsOf, storeTuning } from '../config/deposits.ts'
import { roverScienceStops } from '../config/rover.ts'
import { flightTuning } from '../config/tuning.ts'
import { createCampaign, logOffers, type Campaign } from './campaign.ts'
import { finds } from './finds.ts'
import { missions, type MissionDef } from './mission.ts'
import {
  availableUpgrades,
  buyCheck,
  buyUpgrade,
  craftStats,
  missingMaterials,
  missingPrerequisite,
  newlyOffered,
  upgradeById,
  upgrades,
} from './upgrades.ts'

const chain = missions.filter((mission) => mission.urgent == null)

/** One thing that happens on the walk, and what it opened. */
type Step = { event: string; added: string[]; insight: number; open: string[] }

function setDone(campaign: Campaign, id: string): Campaign {
  return { ...campaign, missions: campaign.missions.map((state) => (state.id === id ? { ...state, status: 'complete' as const } : state)) }
}

function addUnit(campaign: Campaign, material: string): Campaign {
  return { ...campaign, store: { ...campaign.store, [material]: (campaign.store[material] ?? 0) + storeTuning.unitsPerSample } }
}

/** The upgrades a mission cannot be done without. */
function toolsOf(def: MissionDef): string[] {
  return [...def.upgrades, ...def.shots.flatMap((shot) => shot.installId ?? [])]
}

/**
 * Walks the mission path in its live order. Before each mission the player buys
 * everything the game will sell, gathering whatever the purchase is short of, and
 * Percy's finds come in on the legs before it. `bonus` scales mission Insight, for a
 * player who also samples deposits.
 */
function walk(bonus = 1): { steps: Step[]; campaign: Campaign } {
  let campaign = createCampaign()
  const steps: Step[] = []
  const go = (event: string, next: Campaign) => {
    const added = newlyOffered(campaign, next).map((def) => def.id)
    campaign = next
    const open = availableUpgrades(campaign)
    steps.push({ event, added, insight: campaign.insight, open: open.map((def) => def.id) })
  }
  const spend = () => {
    for (let bought = true; bought; ) {
      bought = false
      for (const def of availableUpgrades(campaign)) {
        // Materials are out there to gather: only Insight holds this player back.
        const stocked = { ...campaign, store: { ...campaign.store } }
        for (const [id, short] of Object.entries(missingMaterials(campaign, def))) stocked.store[id] = (stocked.store[id] ?? 0) + short
        if (buyCheck(stocked, def.id) !== 'ok') continue
        go(`buy ${def.id}`, buyUpgrade(stocked, def.id))
        bought = true
        break
      }
    }
  }
  let legsSeen = 0
  for (const def of chain) {
    // Percy reaches the mission's stop, finding what there is on the way.
    for (; legsSeen < def.stop; legsSeen += 1) {
      for (const site of roverScienceStops.filter((stop) => stop.leg === legsSeen)) {
        const find = finds.find((item) => item.id === site.find)
        if (!find) continue
        const next = { ...campaign, finds: [...campaign.finds, find.id] }
        go(`find ${find.id}`, find.material ? addUnit(next, find.material) : next)
      }
    }
    spend()
    for (const id of toolsOf(def)) {
      // What the path pays has always covered the tools it needs, however the rest was spent.
      expect(campaign.owned, `${id} for ${def.id} with ${campaign.insight} Insight`).toContain(id)
    }
    if (def.sample) go(`sample ${def.sample.material}`, { ...addUnit(campaign, def.sample.material), analysed: [...campaign.analysed, def.sample.id] })
    const paid = Math.round(def.insight * bonus)
    go(`done ${def.id}`, setDone({ ...campaign, insight: campaign.insight + paid }, def.id))
  }
  spend()
  return { steps, campaign }
}

describe('what the workshop offers along the path', () => {
  for (const bonus of [1, 1.3]) {
    it(`always has something to save for, at ${bonus}× the path's Insight, buying everything on the way`, () => {
      for (const step of walk(bonus).steps) expect(step.open.length, `after ${step.event}, ${step.insight} Insight`).toBeGreaterThan(0)
    })
  }

  it('opens at most 2 at once, 3 at the very most and rarely', () => {
    const { steps } = walk()
    const threes = steps.filter((step) => step.added.length === 3).map((step) => `${step.event}: ${step.added.join(', ')}`)
    for (const step of steps) expect(step.added.length, `${step.event}: ${step.added.join(', ')}`).toBeLessThanOrEqual(3)
    expect(threes.length, threes.join('\n')).toBeLessThanOrEqual(2)
    // SHOW_OFFERS=1 with --silent=false prints the whole walk.
    if (process.env.SHOW_OFFERS) for (const step of steps) console.info(`${String(step.insight).padStart(4)}  ${step.event.padEnd(26)} +[${step.added.join(', ')}]  open ${step.open.length}`)
  })

  it('opens on missions of the path, never on an urgent event that can be missed', () => {
    for (const def of upgrades) if (def.after) expect(chain.map((mission) => mission.id), def.id).toContain(def.after)
  })

  it('offers every upgrade by the end', () => {
    const { campaign } = walk()
    const open = new Set([...campaign.owned, ...availableUpgrades(campaign).map((def) => def.id)])
    // Whatever is left out only waits on a part before it.
    for (const def of upgrades) {
      if (!open.has(def.id)) expect(missingPrerequisite(campaign, def), def.id).toBeDefined()
    }
  })

  it('has several that take no material early: after the scoop, and after basalt sand', () => {
    const start = createCampaign()
    expect(availableUpgrades(start).map((def) => def.id)).toEqual(['scoop-1', 'backup-cell'])
    const scooped = { ...start, owned: ['scoop-1'] }
    expect(newlyOffered(start, scooped).map((def) => def.id)).toEqual(['blade-pitch', 'sample-box-1'])
    for (const id of ['blade-pitch', 'sample-box-1', 'scanner-1']) expect(upgradeById(id)?.materials, id).toBeUndefined()
    expect(newlyOffered(scooped, setDone(scooped, 'basalt-sand')).map((def) => def.id)).toEqual(['scanner-1'])
  })

  it('opens a recipe the moment its last material is met: in the box, in the lab or found by Percy', () => {
    const start = { ...createCampaign(), owned: ['scoop-1'] }
    const offers = (campaign: Campaign) => availableUpgrades(campaign).map((def) => def.id)
    expect(offers(start)).not.toContain('battery-pack')
    const sand = depositsOf('basalt-sand')[0]
    expect(offers({ ...start, carried: [{ sampleId: 'basalt-sand', missionId: '', depositId: sand.id }] })).toContain('battery-pack')
    expect(offers({ ...start, depositsAnalysed: [sand.id] })).toContain('battery-pack')
    expect(offers({ ...start, finds: ['olivine-sand'] })).toContain('rotors-1')
    // Two materials: both have to be met.
    expect(offers({ ...start, store: { carbonate: 1 } })).not.toContain('camera-2')
    expect(offers({ ...start, store: { carbonate: 1, 'spherule-glass': 1 } })).toContain('camera-2')
  })

  it('says what is new in an update, after the news that opened it', () => {
    const start = createCampaign()
    const scooped = { ...start, owned: ['scoop-1'] }
    const told = logOffers(start, scooped)
    expect(told.notice).toBe('New in the workshop: Steeper blades and Bigger sample box.')
    expect(told.log[told.log.length - 1]?.text).toBe(told.notice)
    expect(logOffers(scooped, { ...scooped, insight: 3 }).log).toEqual(scooped.log)
  })

  it('keeps what an older save owns, whatever the offers say now', () => {
    const start = createCampaign()
    const old = { ...start, owned: ['scoop-1', 'battery-deep', 'camera-2'] }
    expect(availableUpgrades(old).map((def) => def.id)).not.toContain('battery-deep')
    expect(buyCheck(old, 'camera-2')).toBe('owned')
    expect(craftStats(old.owned).maxZoom).toBe(8)
  })
})

describe('the tool the next mission needs', () => {
  const before = (id: string) => chain.slice(0, chain.findIndex((def) => def.id === id)).map((def) => def.id)
  const at = (id: string, overrides: Partial<Campaign>): Campaign => ({
    ...before(id).reduce(setDone, createCampaign()),
    ...overrides,
  })

  it('refuses every other upgrade until the drill is fitted, and says which tool', () => {
    const owned = ['scoop-1', 'backup-cell']
    const ready = at('quarry-floor', { owned, insight: 500, store: { hematite: 2, 'basalt-sand': 4 } })
    expect(availableUpgrades(ready)[0].id).toBe('sampler-1')
    for (const def of availableUpgrades(ready)) expect(buyCheck(ready, def.id), def.id).toBe(def.id === 'sampler-1' ? 'ok' : 'tool-first')
    const refused = buyUpgrade(ready, 'battery-pack')
    expect(refused.owned).toEqual(owned)
    expect(refused.insight).toBe(500)
    expect(refused.hint).toMatch(/needs the Drill sampler/)
    const drilled = buyUpgrade(ready, 'sampler-1')
    expect(buyCheck(drilled, 'battery-pack')).toBe('ok')
  })

  it('the drill costs what Hematite nodules pays, and the hematite it brings', () => {
    const drill = upgradeById('sampler-1')!
    expect(drill.cost).toBe(30)
    expect(drill.materials).toEqual({ hematite: 1 })
    expect(missions.find((def) => def.id === 'hematite-nodules')!.insight).toBeGreaterThanOrEqual(drill.cost)
  })

  it('will not sell something that leaves a tool out of reach', () => {
    // 20 Insight in hand, the Backup cell (15) needed before enough comes in.
    const early = at('backup-cell', { owned: ['scoop-1'], insight: 20 })
    expect(buyCheck(early, 'blade-pitch')).toBe('tool-first')
    const sooner = at('dust-devil-tracks', { owned: ['scoop-1'], insight: 20 })
    expect(buyCheck(sooner, 'blade-pitch')).toBe('reserved')
    expect(buyUpgrade(sooner, 'blade-pitch').hint).toMatch(/Save up for the Backup cell/)
    expect(buyCheck({ ...sooner, insight: 40 }, 'blade-pitch')).toBe('ok')
    // The last hematite is kept for the drill, once the missions that bring more are done.
    const last = at('quarry-floor', { owned: ['scoop-1'], insight: 500, store: { hematite: 1 } })
    expect(buyCheck(last, 'battery-dense')).toBe('tool-first')
  })
})

describe('thrust early on', () => {
  it('Steeper blades are felt, and keep thrust to weight above stock with a typical early loadout', () => {
    const stock = flightTuning.thrustToWeight
    const blades = craftStats(['blade-pitch']).thrustToWeight
    // The climb is what thrust is felt in: the margin over weight grows by half or more.
    expect(blades - 1).toBeGreaterThan((stock - 1) * 1.5)
    const early = ['scoop-1', 'backup-cell', 'blade-pitch', 'sample-box-1', 'battery-pack', 'legs-thick', 'scanner-1', 'antenna-mast', 'camera-tele', 'solar-trim', 'fairing-1']
    expect(craftStats(early).thrustToWeight).toBeGreaterThan(stock + 0.05)
    // Even everything heavy on offer before the crater leaves it no worse than stock.
    const heavy = [...early, 'panel-wiper', 'legs-1', 'sample-box-2', 'wind-fin', 'battery-dense', 'sampler-1']
    expect(craftStats(heavy).thrustToWeight).toBeGreaterThanOrEqual(stock)
  })
})
