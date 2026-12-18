import { describe, expect, it } from 'vitest'
import { departures } from '../config/departures.ts'
import { roverScienceStops } from '../config/rover.ts'
import { dustDevilTuning, urgentEvents } from '../config/urgent.ts'
import { parseFinds } from '../game/finds.ts'
import { parseMissions, type MissionDef } from '../game/mission.ts'
import { parseMessages } from '../game/story.ts'
import { parseUpgrades } from '../game/upgrades.ts'
import finds from './finds.json'
import messages from './messages.json'
import missions from './missions.json'
import storms from './storms.json'
import upgrades from './upgrades.json'

const defs = parseMissions(missions)
const byId = new Map(defs.map((def) => [def.id, def]))
const required = defs.filter((def) => def.required)
const upgradeDefs = parseUpgrades(upgrades)
const lastStop = departures.length - 1

/** docs/upgrades.md, "Required purchases on the main path". */
const requiredPurchases = ['scoop-1', 'battery-2', 'sampler-1', 'spectrometer', 'rotors-2', 'light-1', 'antenna-2', 'battery-3', 'radar-1']
/** Costs from docs/upgrades.md, used until an upgrade is in upgrades.json. */
const plannedCosts: Record<string, number> = {
  'battery-1': 30,
  'battery-2': 60,
  'sampler-1': 40,
  spectrometer: 50,
  'rotors-2': 60,
  'light-1': 50,
  'antenna-2': 70,
  'battery-3': 90,
  'radar-1': 80,
}
const cost = (id: string) => upgradeDefs.find((def) => def.id === id)?.cost ?? plannedCosts[id]

describe('content files', () => {
  it('parses the upgrades', () => {
    for (const def of upgradeDefs) {
      expect(def.cost, def.id).toBeGreaterThan(0)
    }
  })

  it('loads every mission in docs/missions.md and keeps storms empty for now', () => {
    expect(storms).toEqual([])
    expect(defs).toHaveLength(49)
    expect(required).toHaveLength(27)
    for (const def of defs) {
      // Rescues pay nothing: Percy moving again is the reward.
      if (def.ending || def.urgent === 'rescue') expect(def.insight, def.id).toBe(0)
      else expect(def.insight, def.id).toBeGreaterThan(0)
    }
    expect(defs.filter((def) => def.ending).map((def) => def.id)).toEqual(['the-source'])
  })

  it('states required on every mission', () => {
    for (const raw of missions as Record<string, unknown>[]) {
      expect(typeof raw.required, String(raw.id)).toBe('boolean')
    }
  })

  it('points missions only at upgrades and finds that exist', () => {
    const upgradeIds = new Set([...upgradeDefs.map((def) => def.id), ...requiredPurchases, 'camera-2', 'heater-1', 'solar-2'])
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

describe('the main path', () => {
  it('holds Percy at each stop only on real, required missions from that stop or earlier', () => {
    expect(departures[lastStop]).toBeNull()
    departures.forEach((list, stop) => {
      if (stop < lastStop) expect(list, `stop ${stop}`).not.toBeNull()
      for (const id of list ?? []) {
        const def = byId.get(id)
        expect(def, `stop ${stop}: ${id}`).toBeDefined()
        expect(def?.required, id).toBe(true)
        expect(def?.stop, id).toBeLessThanOrEqual(stop)
      }
    })
  })

  it('never makes a required mission wait on an optional one', () => {
    for (const def of required) {
      for (const id of def.requires) expect(byId.get(id)?.required, `${def.id} requires ${id}`).toBe(true)
    }
  })

  it('needs only upgrades on the required purchase list for required missions, offered in time', () => {
    for (const def of required) {
      for (const id of def.upgrades) {
        expect(requiredPurchases, `${def.id} needs ${id}`).toContain(id)
        const offered = upgradeDefs.find((upgrade) => upgrade.id === id)?.stop
        if (offered !== undefined) expect(offered, `${id} for ${def.id}`).toBeLessThanOrEqual(def.stop)
      }
    }
  })

  it('takes the main path\'s materials from required samples, and every material from a sample or a find', () => {
    const requiredSamples = new Set(required.flatMap((def) => (def.sample ? [def.sample.id] : [])))
    const anySample = new Set(defs.flatMap((def) => (def.sample ? [def.sample.id] : [])))
    const found = new Set(parseFinds(finds).flatMap((def) => (def.material ? [def.material] : [])))
    for (const raw of upgrades as { id: string; material?: string }[]) {
      if (raw.material === undefined) continue
      if (requiredPurchases.includes(raw.id)) expect(requiredSamples.has(raw.material), `${raw.id} uses ${raw.material}`).toBe(true)
      else expect(anySample.has(raw.material) || found.has(raw.material), `${raw.id} uses ${raw.material}`).toBe(true)
    }
  })

  it('has Percy find a material on the drive before the upgrades that need it are offered', () => {
    for (const find of parseFinds(finds)) {
      if (!find.material) continue
      const stop = roverScienceStops.find((site) => site.find === find.id)
      expect(stop, find.id).toBeDefined()
      for (const raw of upgrades as { id: string; stop: number; material?: string }[]) {
        if (raw.material === find.material) expect(stop!.leg, raw.id).toBeLessThan(raw.stop)
      }
    }
  })

  /**
   * Rule: Insight from required missions at stops 0..N pays for
   * every required upgrade that a required mission at stops 0..N+1 needs. So the
   * player can always buy the next area's required kit from the main path alone;
   * optional missions pay for everything else.
   */
  it('pays for the required upgrades from required Insight one stop ahead', () => {
    const neededAt = new Map<string, number>()
    for (const def of required) {
      for (const id of def.upgrades) neededAt.set(id, Math.min(neededAt.get(id) ?? Infinity, def.stop))
    }
    for (let stop = 0; stop <= lastStop; stop += 1) {
      const earned = sum(required.filter((def) => def.stop <= stop).map((def) => def.insight))
      const spent = sum([...neededAt].filter(([, at]) => at <= stop + 1).map(([id]) => cost(id)))
      expect(earned, `through stop ${stop}`).toBeGreaterThanOrEqual(spent)
    }
  })
})

describe('sample tools', () => {
  /**
   * The scoop and the drill must always be affordable when the first required
   * mission needs them, even for a player who bought every upgrade offered at
   * earlier stops: required Insight from earlier stops, plus that stop's required
   * missions that do not need the tool, covers the tool and whatever else that
   * mission needs.
   */
  it('leaves enough Insight for each sampler however the earlier stops were spent', () => {
    for (const tool of ['scoop-1', 'sampler-1']) {
      const users = required.filter((def) => def.upgrades.includes(tool))
      const at = Math.min(...users.map((def) => def.stop))
      const earned = sum(required.filter((def) => def.stop < at || (def.stop === at && !def.upgrades.includes(tool))).map((def) => def.insight))
      const spent = sum(upgradeDefs.filter((def) => def.stop < at && def.id !== tool).map((def) => def.cost))
      const firstUse = users.filter((def) => def.stop === at)
      const needed = sum([...new Set(firstUse.flatMap((def) => def.upgrades))].map(cost))
      expect(earned - spent, `${tool} at stop ${at}`).toBeGreaterThanOrEqual(needed)
    }
  })

  it('keeps the scoop to loose or soft material: rock and ice need the drill', () => {
    for (const id of ['float-rock', 'inverted-channel', 'dim-eye', 'butte-mudstone', 'sinter-texture', 'alcove-organics', 'quarry-floor']) {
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
      expect(def.finds.some((id) => urgentEvents.some((event) => event.find === id)), def.id).toBe(true)
    }
  })

  it('ties the dust devil to a fleeting mission', () => {
    expect(byId.get(dustDevilTuning.mission)?.urgent).toBe('fleeting')
  })
})

describe('story text', () => {
  const texts = (def: MissionDef) => [def.briefing, def.objective, def.sample?.result ?? '']

  it('never makes NASA or JPL a speaker', () => {
    for (const def of defs) for (const text of texts(def)) expect(text, def.id).not.toMatch(/\bNASA\b|\bJPL\b/)
    for (const message of parseMessages(messages)) expect(message.text, message.id).not.toMatch(/\bNASA\b|\bJPL\b/)
  })

  it('gives distances and directions through templates, not literal numbers', () => {
    // Raw JSON text: a figure followed by a compass word means a hand-written direction.
    const literal = /\d\s*(?:m|metres?|km)\s+(?:to the\s+)?(?:north|south|east|west)/i
    for (const raw of missions as { id: string; briefing: string; objective: string }[]) {
      expect(raw.briefing, raw.id).not.toMatch(literal)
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

  it('keeps the ten finds: five for the story, three materials for the workshop, two urgent events', () => {
    expect(parseFinds(finds).map((def) => def.id)).toEqual([
      'pebbles',
      'carbonate-vein',
      'sinter-texture',
      'the-tone',
      'tone-summit',
      'olivine-sand',
      'hematite',
      'opal',
      'stuck-stair',
      'dust-devil',
    ])
  })
})

function sum(values: number[]): number {
  return values.reduce((total, value) => total + value, 0)
}
