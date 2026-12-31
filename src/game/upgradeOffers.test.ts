import { describe, expect, it } from 'vitest'
import { depositsOf, storeTuning } from '../config/deposits.ts'
import { roverScienceStops } from '../config/rover.ts'
import { flightTuning } from '../config/tuning.ts'
import { createCampaign, logOffers, type Campaign } from './campaign.ts'
import { finds } from './finds.ts'
import { materialById } from './materials.ts'
import { missions, type MissionDef } from './mission.ts'
import {
  availableUpgrades,
  buyCheck,
  buyUpgrade,
  craftStats,
  missingMaterials,
  missingPrerequisite,
  neededTool,
  newlyOffered,
  upgradeById,
  upgrades,
} from './upgrades.ts'

const chain = missions.filter((mission) => mission.urgent == null)
/** What every player comes to: the chain, and events that wait to be done, in the order they come. */
const path = missions.filter((mission) => mission.urgent == null || mission.urgent === 'lasting')

/** One thing that happens on the walk, and what it opened. */
type Step = { event: string; added: string[]; insight: number; open: string[] }

function setDone(campaign: Campaign, id: string): Campaign {
  return { ...campaign, missions: campaign.missions.map((state) => (state.id === id ? { ...state, status: 'complete' as const } : state)) }
}

function addUnit(campaign: Campaign, material: string): Campaign {
  return { ...campaign, store: { ...campaign.store, [material]: (campaign.store[material] ?? 0) + storeTuning.unitsPerSample } }
}

/** Loose samples the player is pointed to but no mission asks for: the mission that points, and the material. */
const leads: Record<string, string> = { 'the-black-boulder': 'meteoric-iron', 'the-hot-springs': 'sulfur' }

/** The upgrades a mission cannot be done without. */
function toolsOf(def: MissionDef): string[] {
  return [...def.upgrades, ...def.shots.flatMap((shot) => shot.installId ?? [])]
}

/**
 * Walks the mission path in its live order. Before each mission the player buys
 * everything the game will sell, gathering whatever the purchase is short of, and
 * Percy's finds come in on the legs before it. The first of a material no mission samples
 * comes in once the player is pointed to it. `bonus` scales mission Insight, for a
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
  for (const def of path) {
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
    const lead = leads[def.id]
    if (lead) go(`scan ${lead}`, { ...addUnit(campaign, lead), depositsAnalysed: [...campaign.depositsAnalysed, depositsOf(lead)[0].id] })
  }
  spend()
  return { steps, campaign }
}

describe('what the workshop offers along the path', () => {
  for (const bonus of [1, 1.15]) {
    it(`has something to save for up to the last offer, at ${bonus}× the path's Insight, buying everything on the way`, () => {
      const { steps } = walk(bonus)
      // From the first patch of sand: the pad missions are lesson enough.
      const first = steps.findIndex((step) => step.event === 'done basalt-sand')
      const last = steps.findLastIndex((step) => step.added.length > 0)
      const bare = steps.slice(first, last).filter((step) => step.open.length === 0).map((step) => step.event)
      // There are few enough upgrades to catch up with the workshop now and then, but not for long.
      expect(bare.length, bare.join(', ')).toBeLessThanOrEqual(steps.slice(first, last).length / 4)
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
    for (const def of upgrades) if (def.after) expect(path.map((mission) => mission.id), def.id).toContain(def.after)
  })

  it('offers every upgrade by the end', () => {
    const { campaign } = walk()
    const open = new Set([...campaign.owned, ...availableUpgrades(campaign).map((def) => def.id)])
    // Whatever is left out only waits on a part before it.
    for (const def of upgrades) {
      if (!open.has(def.id)) expect(missingPrerequisite(campaign, def), def.id).toBeDefined()
    }
  })

  it('starts with the scoop, opens the scanner for the first patch of sand, and the battery pack on it', () => {
    const start = createCampaign()
    expect(availableUpgrades(start).map((def) => def.id)).toEqual(['scoop-1'])
    const kitted = { ...start, owned: ['scoop-1'] }
    expect(newlyOffered(kitted, addUnit(setDone(kitted, 'black-sand'), 'basalt-sand')).map((def) => def.id)).toEqual(['battery-pack'])
    // The first sample can be anywhere: the scanner is there to find it, and what is left after the scoop pays for it.
    expect(newlyOffered(kitted, setDone(kitted, 'lines-in-the-sand')).map((def) => def.id)).toEqual(['scanner-1'])
    const earned = chain.slice(0, chain.findIndex((def) => def.id === 'black-sand')).reduce((sum, def) => sum + def.insight, 0)
    const cost = (id: string) => upgrades.find((def) => def.id === id)!.cost
    expect(earned).toBeGreaterThanOrEqual(cost('scoop-1') + cost('scanner-1'))
  })

  it('shows an upgrade only once Percy has had each of its materials, even if they are used up', () => {
    const offers = (campaign: Campaign) => availableUpgrades(campaign).map((def) => def.id)
    const done = setDone({ ...createCampaign(), owned: ['scoop-1'], insight: 500 }, 'the-black-boulder')
    expect(offers(done)).not.toContain('legs-1')
    const home = addUnit(done, 'meteoric-iron')
    expect(newlyOffered(done, home).map((def) => def.id)).toEqual(['legs-1'])
    expect(offers({ ...done, depositsAnalysed: [depositsOf('meteoric-iron')[0].id] })).toContain('legs-1')
    // Efficient blades take two: the sand alone does not open them, Percy's olivine does.
    const sand = addUnit(setDone(done, 'the-view-from-the-butte'), 'basalt-sand')
    expect(offers(sand)).not.toContain('rotors-1')
    expect(offers({ ...sand, finds: ['olivine-sand'] })).toContain('rotors-1')
  })

  it('never opens anything on the path before its materials are home', () => {
    const { steps } = walk()
    const home = new Set<string>()
    for (const step of steps) {
      const [kind, id] = step.event.split(' ')
      if (kind === 'sample' || kind === 'scan') home.add(id)
      if (kind === 'find') home.add(finds.find((find) => find.id === id)?.material ?? '')
      for (const added of step.added) for (const material of Object.keys(upgradeById(added)?.materials ?? {})) expect(home, `${added} at ${step.event}`).toContain(material)
    }
  })

  it('does not block the workshop for a tool whose material is not home yet', () => {
    const waiting = { ...createCampaign(), owned: ['scoop-1', 'sampler-1', 'spectrometer', 'winch-1'], missions: createCampaign().missions.map((state, index) => (index < missions.findIndex((def) => def.id === 'out-of-the-sun') ? { ...state, status: 'complete' as const } : state)) }
    expect(neededTool(waiting)).toBeUndefined()
    expect(neededTool({ ...waiting, finds: ['opal'] })?.tool.id).toBe('light-1')
  })

  it('has every material it asks for on open ground by then: some patch is nearer than the next region', () => {
    for (const def of upgrades) for (const id of Object.keys(def.materials ?? {})) if (!materialById(id)?.only) expect(depositsOf(id).length, `${def.id} ${id}`).toBeGreaterThanOrEqual(2)
  })

  it('says what is new in an update, after the news that opened it', () => {
    const start = createCampaign()
    const before = { ...start, owned: ['scoop-1'], analysed: ['basalt-sand'] }
    const sand = setDone(before, 'scout-percys-path')
    const told = logOffers(before, sand)
    expect(told.notice).toBe('New in the workshop: Smooth fairing.')
    expect(told.log[told.log.length - 1]?.text).toBe(told.notice)
    expect(logOffers(sand, { ...sand, insight: 3 }).log).toEqual(sand.log)
  })

  it('keeps what an older save owns, whatever the offers say now', () => {
    const start = createCampaign()
    const old = { ...start, owned: ['scoop-1', 'rotors-carbon'] }
    expect(buyCheck(old, 'rotors-carbon')).toBe('owned')
  })
})

describe('the tool the next mission needs', () => {
  const before = (id: string) => chain.slice(0, chain.findIndex((def) => def.id === id)).map((def) => def.id)
  const at = (id: string, overrides: Partial<Campaign>): Campaign => ({
    ...before(id).reduce(setDone, createCampaign()),
    ...overrides,
  })

  it('refuses every other upgrade until the drill is fitted, and says which tool', () => {
    const owned = ['scoop-1']
    const ready = at('the-oldest-mud', { owned, insight: 500, store: { hematite: 2, 'basalt-sand': 4 } })
    expect(availableUpgrades(ready)[0].id).toBe('sampler-1')
    for (const def of availableUpgrades(ready)) expect(buyCheck(ready, def.id), def.id).toBe(def.id === 'sampler-1' ? 'ok' : 'tool-first')
    const refused = buyUpgrade(ready, 'battery-pack')
    expect(refused.owned).toEqual(owned)
    expect(refused.insight).toBe(500)
    expect(refused.hint).toMatch(/needs the Drill sampler/)
    const drilled = buyUpgrade(ready, 'sampler-1')
    expect(buyCheck(drilled, 'battery-pack')).toBe('ok')
  })

  it('the drill costs what Hematite spherules pays, and the hematite it brings', () => {
    const drill = upgradeById('sampler-1')!
    expect(drill.cost).toBe(30)
    expect(drill.materials).toEqual({ hematite: 1 })
    expect(missions.find((def) => def.id === 'martian-blueberries')!.insight).toBeGreaterThanOrEqual(drill.cost)
  })

  it('will not sell something that leaves a tool out of reach', () => {
    // The Landing light (50) is needed one mission on, and this one pays less than that.
    const rich = at('percy-on-the-ramp', {
      owned: ['scoop-1', 'sampler-1', 'spectrometer', 'winch-1'],
      insight: 100,
      store: { magnetite: 2, clay: 1, opal: 1 },
    })
    expect(buyCheck(rich, 'charge-converter')).toBe('reserved')
    expect(buyUpgrade(rich, 'charge-converter').hint).toMatch(/Save up for the Landing light/)
    expect(buyCheck({ ...rich, insight: 130 }, 'charge-converter')).toBe('ok')
  })
})

describe('thrust early on', () => {
  it('Efficient blades are felt, and keep thrust to weight above stock with a typical early loadout', () => {
    const stock = flightTuning.thrustToWeight
    const blades = craftStats(['rotors-1']).thrustToWeight
    // The climb is what thrust is felt in: the margin over weight grows by half or more.
    expect(blades - 1).toBeGreaterThan((stock - 1) * 1.5)
    const early = ['scoop-1', 'rotors-1', 'sample-box-1', 'battery-pack', 'legs-1', 'scanner-1', 'antenna-mast', 'camera-tele', 'fairing-1', 'solar-wide']
    expect(craftStats(early).thrustToWeight).toBeGreaterThan(stock + 0.05)
    // Even everything heavy on offer before Stronger motors leaves it no worse than stock.
    const heavy = [...early, 'gyro-1', 'sampler-1', 'spectrometer', 'winch-1', 'charge-converter', 'sample-box-2']
    expect(craftStats(heavy).thrustToWeight).toBeGreaterThanOrEqual(stock)
  })
})
