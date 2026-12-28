import { describe, expect, it } from 'vitest'
import { depositsAtStop, deposits, depositDistance, storeTuning } from '../config/deposits.ts'
import { departures } from '../config/departures.ts'
import { holdPoint, percyHolds } from '../config/holds.ts'
import { plan, routeStops } from '../config/map.ts'
import { roverScienceStops } from '../config/rover.ts'
import { conditionEvents, dustDevilTuning, urgentEvents } from '../config/urgent.ts'
import { sampleInsight } from '../game/lab.ts'
import { parseFinds } from '../game/finds.ts'
import { parseMaterials } from '../game/materials.ts'
import { parseMissions, type MissionDef, type SampleTool } from '../game/mission.ts'
import { parseMessages } from '../game/story.ts'
import { parseUpgrades } from '../game/upgrades.ts'
import finds from './finds.json'
import materials from './materials.json'
import messages from './messages.json'
import missionStory from './missionStory.json'
import { parseMissionStory } from '../game/debrief.ts'
import missions from './missions.json'
import upgrades from './upgrades.json'

const defs = parseMissions(missions)
const byId = new Map(defs.map((def) => [def.id, def]))
/** Every remaining mission is on the path. */
const chain = defs.filter((def) => def.urgent == null)
const path = chain
const upgradeDefs = parseUpgrades(upgrades)
const lastStop = departures.length - 1

/**
 * docs/upgrades.md, "Required purchases on the main path": only true tool gates.
 * Upgrades help; they do not gate. Range is never a requirement.
 */
const requiredPurchases = ['scoop-1', 'sampler-1', 'spectrometer', 'winch-1', 'light-1', 'radar-1']
const upgradeOf = (id: string) => upgradeDefs.find((def) => def.id === id)!
const cost = (id: string) => upgradeOf(id).cost
const materialIds = new Set(parseMaterials(materials).map((def) => def.id))
/** Materials with one piece in the whole game, from a mission. */
const onlyOne = new Set(parseMaterials(materials).filter((def) => def.only).map((def) => def.id))

describe('content files', () => {
  it('gives every mission a why and a learned line, and nothing else', () => {
    const stories = parseMissionStory(missionStory)
    for (const def of defs) expect(stories[def.id], def.id).toBeDefined()
    for (const id of Object.keys(stories)) expect(byId.has(id), `stray missionStory id ${id}`).toBe(true)
  })

  it('parses the upgrades', () => {
    for (const def of upgradeDefs) {
      expect(def.cost, def.id).toBeGreaterThan(0)
    }
  })

  it('loads every mission in docs/missions.md', () => {
    expect(defs).toHaveLength(46)
    expect(chain).toHaveLength(40)
    for (const def of defs) {
      expect(def.purpose.length, def.id).toBeGreaterThan(0)
      // Rescues pay nothing: Percy moving again is the reward. A workshop tutorial pays in the part it fits.
      const tutorial = def.shots.every((shot) => shot.check === 'install')
      if (def.ending || def.urgent === 'rescue' || tutorial) expect(def.insight, def.id).toBe(0)
      else expect(def.insight, def.id).toBeGreaterThan(0)
    }
    expect(defs.filter((def) => def.ending).map((def) => def.id)).toEqual(['the-source'])
  })

  it('states purpose on every mission and drops required', () => {
    for (const raw of missions as Record<string, unknown>[]) {
      expect(raw.required, String(raw.id)).toBeUndefined()
      expect(Array.isArray(raw.purpose) && (raw.purpose as unknown[]).length > 0, String(raw.id)).toBe(true)
    }
  })

  it('keeps the chain linear so only one non-urgent mission can open', () => {
    expect(chain[0]?.id).toBe('test-flight')
    expect(chain[0]?.requires).toEqual([])
    for (let i = 1; i < chain.length; i += 1) {
      expect(chain[i]?.requires, chain[i]?.id).toEqual([chain[i - 1]!.id])
    }
    for (const def of defs.filter((item) => item.urgent)) expect(def.requires, def.id).toEqual([])
  })

  it('points missions only at upgrades and finds that exist', () => {
    const upgradeIds = new Set(upgradeDefs.map((def) => def.id))
    const findIds = new Set(parseFinds(finds).map((def) => def.id))
    for (const def of defs) {
      for (const id of def.upgrades) expect(upgradeIds.has(id), `${def.id} needs ${id}`).toBe(true)
      for (const id of def.finds) expect(findIds.has(id), `${def.id} needs find ${id}`).toBe(true)
    }
  })

  it('lists instruments and the light among a mission\'s upgrades when its shots use them', () => {
    for (const def of defs) {
      for (const shot of def.shots) {
        if (shot.instrument === 'spectrometer') expect(def.upgrades, def.id).toContain('spectrometer')
        if (shot.instrument === 'radar') expect(def.upgrades, def.id).toContain('radar-1')
        if (shot.light) expect(def.upgrades, def.id).toContain('light-1')
        if (shot.sample === 'drill') expect(def.upgrades, def.id).toContain('sampler-1')
      }
    }
  })
})

describe('The main path', () => {
  it('holds Percy at each stop only on real chain missions from that stop or earlier', () => {
    expect(departures[lastStop]).toBeNull()
    departures.forEach((list, stop) => {
      if (stop < lastStop) expect(list, `stop ${stop}`).not.toBeNull()
      for (const id of list ?? []) {
        const def = byId.get(id)
        expect(def, `stop ${stop}: ${id}`).toBeDefined()
        expect(def?.urgent, id).toBeUndefined()
      }
    })
  })

  it('never makes a chain mission wait on an urgent one', () => {
    for (const def of chain) {
      for (const id of def.requires) expect(byId.get(id)?.urgent, `${def.id} requires ${id}`).toBeUndefined()
    }
  })

  it('needs only upgrades on the tool purchase list, opened by an earlier mission if any', () => {
    // A tool goes on offer a few missions ahead of the one that needs it (upgradeOffers.test.ts walks the path).
    for (const def of path) {
      for (const id of def.upgrades) {
        expect(requiredPurchases, `${def.id} needs ${id}`).toContain(id)
        const after = upgradeOf(id).after
        if (after) expect(chain.findIndex((item) => item.id === after), `${id} for ${def.id}`).toBeLessThan(chain.indexOf(def))
      }
    }
  })

  it('names a known material on every sample, and has a deposit for every material', () => {
    for (const def of defs) if (def.sample) expect(materialIds.has(def.sample.material), `${def.id}: ${def.sample.material}`).toBe(true)
    for (const find of parseFinds(finds)) {
      if (find.material) expect(materialIds.has(find.material), find.id).toBe(true)
      if (find.noticed) expect(deposits.some((deposit) => deposit.material === find.noticed), find.id).toBe(true)
    }
    for (const id of materialIds) expect(deposits.some((deposit) => deposit.material === id), id).toBe(!onlyOne.has(id))
    for (const deposit of deposits) expect(materialIds.has(deposit.material), deposit.id).toBe(true)
  })

  it('can gather every material an upgrade uses', () => {
    for (const def of upgradeDefs) {
      for (const [id, count] of Object.entries(def.materials ?? {})) {
        const units = onlyOne.has(id)
          ? defs.filter((item) => item.sample?.material === id).length * storeTuning.unitsPerSample
          : deposits.filter((item) => item.material === id).length * storeTuning.unitsPerSample
        expect(units, `${def.id} uses ${id}`).toBeGreaterThanOrEqual(count)
      }
    }
  })

  it('teaches every material through the chain or a mission that waits, including hematite before the first required drill', () => {
    const stories = parseMissionStory(missionStory)
    for (const id of materialIds) {
      const teacher = defs.filter((def) => !def.urgent || def.urgent === 'lasting').find((def) => def.sample?.material === id)
      if (!teacher) throw new Error(`No mission teaches ${id}`)
      // Workshop uses can be explained after the lab identifies an unknown sample.
      const story = stories[teacher.id]
      expect([story?.why, teacher.briefing, teacher.sample?.result, story?.learned].join(' '), id).toMatch(/workshop/i)
    }
    expect(chain.findIndex((def) => def.id === 'hematite-nodules')).toBeLessThan(
      chain.findIndex((def) => def.upgrades.includes('sampler-1')),
    )
  })

  it('keeps Percy\'s finds a bonus: every material Percy finds also has a deposit', () => {
    for (const find of parseFinds(finds)) {
      if (!find.material) continue
      expect(roverScienceStops.some((site) => site.find === find.id), find.id).toBe(true)
      expect(deposits.some((deposit) => deposit.material === find.material), find.id).toBe(true)
    }
  })

  it('needs no material for the scoop, the tool that gathers the first materials', () => {
    expect(upgradeOf('scoop-1').materials).toBeUndefined()
    expect(upgradeOf('backup-cell').materials).toBeUndefined()
  })

  /**
   * Softlock guard: arriving at a stop with 0 Insight and an empty store, the player
   * can still afford every upgrade that stop's missions need, from the
   * deposits in reach of it (each gives one sample, paying at the lowest rate, as if
   * plenty of the material had come before) plus that stop's missions that do not need
   * those upgrades. Upgrades needed at earlier stops count as owned. From the hills
   * on; the scoop at stops 0–1 is covered by the sampler test below.
   */
  it('never leaves a player unable to afford a tool upgrade', () => {
    for (let stop = 2; stop <= lastStop; stop += 1) {
      const owned = new Set(path.filter((def) => def.stop < stop).flatMap((def) => def.upgrades))
      const here = path.filter((def) => def.stop === stop)
      const needs = [...new Set(here.flatMap((def) => def.upgrades))].filter((id) => !owned.has(id))
      if (needs.length === 0) continue
      const tools = new Set<SampleTool>()
      if (owned.has('scoop-1') || owned.has('sampler-1')) tools.add('scoop')
      if (owned.has('sampler-1')) tools.add('drill')
      // Missions at this stop flyable with what is owned, following `requires`.
      const doable = new Set<string>()
      for (let grew = true; grew; ) {
        grew = false
        for (const def of here) {
          if (doable.has(def.id) || !def.upgrades.every((id) => owned.has(id))) continue
          if (!def.requires.every((id) => doable.has(id) || (byId.get(id)?.stop ?? 0) < stop)) continue
          doable.add(def.id)
          grew = true
        }
      }
      const at = plan(routeStops[stop - 1].at)
      const reachable = depositsAtStop(stop).filter(
        (deposit) => tools.has(deposit.tool) && depositDistance(deposit, at.x, at.z) <= storeTuning.reachMetres,
      )
      let insight = reachable.length * sampleInsight(Infinity)
      const units: Record<string, number> = {}
      for (const deposit of reachable) units[deposit.material] = (units[deposit.material] ?? 0) + storeTuning.unitsPerSample
      for (const id of doable) {
        const def = byId.get(id)!
        insight += def.insight
        if (def.sample) units[def.sample.material] = (units[def.sample.material] ?? 0) + storeTuning.unitsPerSample
      }
      const wanted: Record<string, number> = {}
      for (const id of needs) {
        for (const [material, count] of Object.entries(upgradeOf(id).materials ?? {})) wanted[material] = (wanted[material] ?? 0) + count
      }
      expect(insight, `stop ${stop}: Insight for ${needs.join(', ')}`).toBeGreaterThanOrEqual(sum(needs.map(cost)))
      for (const [material, count] of Object.entries(wanted)) {
        expect(units[material] ?? 0, `stop ${stop}: ${material} for ${needs.join(', ')}`).toBeGreaterThanOrEqual(count)
      }
      expect(sum(Object.values(wanted)), `stop ${stop}: fits the stock store`).toBeLessThanOrEqual(storeTuning.baseSlots)
    }
  })

  /**
   * Rule: Insight from missions at stops 0..N pays for
   * every tool upgrade that a mission at stops 0..N+1 needs. So the
   * player can always buy the next area's kit from the path alone.
   */
  it('pays for the tool upgrades from path Insight one stop ahead', () => {
    const neededAt = new Map<string, number>()
    for (const def of path) {
      for (const id of def.upgrades) neededAt.set(id, Math.min(neededAt.get(id) ?? Infinity, def.stop))
    }
    for (let stop = 0; stop <= lastStop; stop += 1) {
      const earned = sum(path.filter((def) => def.stop <= stop).map((def) => def.insight))
      const spent = sum([...neededAt].filter(([, at]) => at <= stop + 1).map(([id]) => cost(id)))
      expect(earned, `through stop ${stop}`).toBeGreaterThanOrEqual(spent)
    }
  })
})

describe('sample tools', () => {
  it('takes any patch of the material for every sample that is about the material, and names no patch', () => {
    // These four are about the place: a core of the crater floor, the delta and the canyon's shaded mud, and the pool under the fall.
    const places = ['quarry-floor', 'delta-front', 'alcove-organics', 'narrows']
    for (const def of chain) {
      for (const shot of def.shots.filter((item) => item.sample)) {
        if (places.includes(def.id)) {
          expect(shot.patch, def.id).toBeUndefined()
          continue
        }
        expect(shot.patch, def.id).toBe(def.sample?.material)
        expect(shot.site, def.id).toBeUndefined()
        // One is laid out for it at Percy's stop, so there is always something to find.
        const laid = deposits.find((deposit) => deposit.site && deposit.material === shot.patch)
        expect(laid, def.id).toMatchObject({ tool: shot.sample, radius: 4 })
        const percy = holdPoint(percyHolds[def.id].stop, percyHolds[def.id].at)
        expect(depositDistance(laid!, percy.x, percy.z), def.id).toBeLessThan(storeTuning.reachMetres)
        // Its tool takes every other patch too.
        for (const deposit of deposits) if (deposit.material === shot.patch) expect(deposit.tool, deposit.id).toBe(shot.sample)
      }
    }
  })

  /**
   * The last mission before the drill's first job pays for it alone, whatever else was
   * bought before. The workshop keeps the price of every tool back as well
   * (upgradeOffers.test.ts).
   */
  it('pays for the drill with the mission before its first job', () => {
    const first = chain.findIndex((def) => def.upgrades.includes('sampler-1'))
    expect(chain[first - 1].insight).toBeGreaterThanOrEqual(cost('sampler-1'))
  })

  it('keeps the scoop to loose or soft material: rock and ice need the drill', () => {
    for (const id of ['float-rock', 'shore-hill', 'delta-front', 'dim-eye', 'sinter-texture', 'alcove-organics', 'quarry-floor']) {
      expect(byId.get(id)?.shots.some((shot) => shot.sample === 'scoop'), id).toBe(false)
    }
  })
})

describe('urgent missions', () => {
  const findIds = new Set(parseFinds(finds).map((def) => def.id))
  const urgent = defs.filter((def) => def.urgent)

  it('fires each event at a find that opens an urgent mission at that leg\'s stop', () => {
    for (const event of urgentEvents) {
      expect(findIds.has(event.find), event.find).toBe(true)
      // Percy stopping at the split opens Scout Percy's path, a mission on the main chain.
      if (event.find === 'route-split') continue
      const opened = urgent.filter((def) => def.finds.includes(event.find))
      expect(opened.length, event.find).toBeGreaterThan(0)
      for (const def of opened) {
        // Percy is on the leg out of this stop when it happens.
        expect(def.stop, def.id).toBe(event.leg)
        // A rescue holds Percy; a fleeting event does not.
        expect(def.urgent, def.id).toBe(event.stuck ? 'rescue' : 'fleeting')
        expect(def.requires, `${def.id}: opens on the find alone`).toEqual([])
      }
    }
  })

  it('opens every urgent mission from an event', () => {
    for (const def of urgent) {
      expect(def.finds.some((id) => [...urgentEvents, ...conditionEvents].some((event) => event.find === id)), def.id).toBe(true)
    }
  })

  it('opens a mission from a weather or sky event wherever Percy is once it can happen', () => {
    for (const event of conditionEvents) {
      expect(findIds.has(event.find), event.find).toBe(true)
      const opened = urgent.filter((def) => def.finds.includes(event.find))
      expect(opened.length, event.find).toBeGreaterThan(0)
      for (const def of opened) {
        expect(def.stop, def.id).toBeLessThanOrEqual(event.minStop)
        expect(def.urgent, def.id).toBe(event.stuck ? 'rescue' : event.when === 'meteorite' ? 'lasting' : 'fleeting')
      }
    }
  })

  it('ties the dust devil to a fleeting mission', () => {
    expect(byId.get(dustDevilTuning.mission)?.urgent).toBe('fleeting')
  })

  it('keeps rescues at 0 Insight and fleeting events on a short life', () => {
    for (const def of urgent) {
      if (def.urgent === 'rescue') {
        expect(def.insight, def.id).toBe(0)
        expect(def.lifeSols, def.id).toBeUndefined()
      }
      if (def.urgent === 'fleeting') expect(def.lifeSols, def.id).toBeGreaterThan(0)
    }
    expect(byId.get('dust-devil')).toMatchObject({ urgent: 'fleeting', lifeSols: 0.1 })
    expect(byId.get('stuck-stair')).toMatchObject({ urgent: 'rescue', insight: 0 })
  })
})

describe('story text', () => {
  const texts = (def: MissionDef) => [def.briefing ?? '', def.objective, def.sample?.result ?? '']

  it('never makes NASA or JPL a speaker', () => {
    for (const def of defs) for (const text of texts(def)) expect(text, def.id).not.toMatch(/\bNASA\b|\bJPL\b/)
    for (const message of parseMessages(messages)) expect(message.text, message.id).not.toMatch(/\bNASA\b|\bJPL\b/)
  })

  it('gives distances and directions through templates, not literal numbers', () => {
    // Raw JSON text: a figure followed by a compass word means a hand-written direction.
    const literal = /\d\s*(?:m|metres?|km)\s+(?:to the\s+)?(?:north|south|east|west)/i
    for (const raw of missions) {
      if (raw.briefing) expect(raw.briefing, raw.id).not.toMatch(literal)
      expect(raw.objective, raw.id).not.toMatch(literal)
    }
  })

  it('files every message on an event that can happen', () => {
    const samples = new Set(defs.flatMap((def) => (def.sample ? [def.sample.id] : [])))
    const findIds = new Set(parseFinds(finds).map((def) => def.id))
    for (const { id, on } of parseMessages(messages)) {
      if (on.kind === 'mission-complete') expect(byId.has(on.id), id).toBe(true)
      if (on.kind === 'analysis-done') expect(samples.has(on.sampleId), id).toBe(true)
      if (on.kind === 'find') expect(findIds.has(on.id), id).toBe(true)
      if (on.kind === 'stop-reached') expect(on.stop >= 1 && on.stop <= lastStop, id).toBe(true)
    }
  })

  it('keeps the fifteen finds: the route split, five for the story, three materials for the workshop, six urgent events', () => {
    expect(parseFinds(finds).map((def) => def.id)).toEqual([
      'route-split',
      'pebbles',
      'shore-carbonate',
      'sinter-texture',
      'the-tone',
      'tone-summit',
      'olivine-sand',
      'hematite',
      'opal',
      'stuck-stair',
      'dust-devil',
      'dusty-cameras',
      'earth-photo',
      'phobos-sun',
      'meteorite',
    ])
  })
})

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}
