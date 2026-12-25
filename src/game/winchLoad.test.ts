import { describe, expect, it } from 'vitest'
import { sites } from '../config/sites.ts'
import { flightTuning, terrainTuning } from '../config/tuning.ts'
import { cargoTuning, winchTuning, type WinchTuning } from '../config/winch.ts'
import { advanceFlight, createFlightState, zeroFlightInput, type FlightInput, type FlightState } from './flight.ts'
import { loadGround, overOpening, rimHeight } from './loadGround.ts'
import { axesFromQuat } from './quat.ts'
import { terrainHeight } from './terrain.ts'
import { flightConfigFor } from './upgrades.ts'
import type { Vec3 } from './vec.ts'
import { advanceLoad, loadEnergy, loadSpeed, stowedLoad, winchAnchor, withLoad, type LoadWorld, type WinchLoad } from './winchLoad.ts'

const g = flightTuning.gravity
const air: LoadWorld = { ground: () => ({ floor: -1000 }) }
const floorAt = (floor: number): LoadWorld => ({ ground: () => ({ floor }) })
const still: Vec3 = { x: 0, y: 0, z: 0 }
/** The drum locked, so only the swing moves. */
const locked: WinchTuning = { ...winchTuning, payOut: 0, slowPayOut: 0, windIn: 0 }

/** Hanging `length` down, swung `off` metres to one side. */
function swung(length: number, off: number): WinchLoad {
  return { ...stowedLoad(still), length, position: { x: off, y: -Math.sqrt(length ** 2 - off ** 2), z: 0 } }
}

function run(load: WinchLoad, seconds: number, dt: number, step: (load: WinchLoad, t: number) => WinchLoad): WinchLoad {
  let next = load
  for (let t = 0; t < seconds - 1e-9; t += dt) next = step(next, t)
  return next
}

const offset = (load: WinchLoad) => Math.hypot(load.position.x - load.anchor.x, load.position.z - load.anchor.z)
const lineOut = (load: WinchLoad) =>
  Math.hypot(load.position.x - load.anchor.x, load.position.y - load.anchor.y, load.position.z - load.anchor.z)

describe('the swing', () => {
  it.each([1, 2, 4, 8, 12])('settles from a metre of swing within three seconds on %s m of line, and never gains energy', (length) => {
    let energy = Infinity
    const end = run(swung(length, Math.min(1, length * 0.6)), 3, 1 / 120, (load) => {
      const next = advanceLoad(load, still, false, 1 / 120, g, air, locked)
      const now = loadEnergy(next, g, locked)
      expect(now).toBeLessThanOrEqual(energy + 1e-9)
      energy = now
      return next
    })
    expect(offset(end)).toBeLessThan(0.15)
  })

  it('is lively enough to need flying: it swings past the middle', () => {
    let lowest = 0
    run(swung(6, 1), 4, 1 / 120, (load) => {
      const next = advanceLoad(load, still, false, 1 / 120, g, air, locked)
      lowest = Math.min(lowest, next.position.x)
      return next
    })
    expect(lowest).toBeLessThan(-0.08)
  })

  it('moves the same at 120, 60 and 20 frames a second', () => {
    const at = (dt: number) => run(swung(6, 2), 1.5, dt, (load) => advanceLoad(load, still, false, dt, g, air, locked)).position
    for (const dt of [1 / 60, 1 / 20]) {
      expect(at(dt).x).toBeCloseTo(at(1 / 120).x, 2)
      expect(at(dt).y).toBeCloseTo(at(1 / 120).y, 2)
    }
  })

  it('stowed, it stays snug under her through hard flying', () => {
    let worst = 0
    run(stowedLoad(still), 6, 1 / 60, (load, t) => {
      const next = advanceLoad(load, { x: 3 * Math.sin(1.5 * (t + 1 / 60)), y: 0, z: 0 }, false, 1 / 60, g, air)
      worst = Math.max(worst, offset(next))
      return next
    })
    expect(worst).toBeLessThan(0.2)
  })

  it('stays on its line, and finite, whatever the drum does', () => {
    let load = stowedLoad(still)
    let t = 0
    for (let i = 0; i < 2000; i += 1) {
      const dt = [1 / 240, 1 / 60, 1 / 12, 0.5][i % 4]
      t += dt
      const anchor = { x: 4 * Math.sin(3.1 * t), y: 3 * Math.sin(4.7 * t), z: 4 * Math.cos(2.3 * t) }
      load = advanceLoad(load, anchor, i % 500 < 300, dt, g, floorAt(-6))
      expect(lineOut(load)).toBeLessThanOrEqual(load.length + 0.5)
      expect(Number.isFinite(load.position.x + load.pull.x + load.pull.y)).toBe(true)
      expect(Math.hypot(load.pull.x, load.pull.y, load.pull.z)).toBeLessThanOrEqual(g * winchTuning.maxPull + 1e-9)
    }
  })

  it('goes along when she is put somewhere else', () => {
    const load = advanceLoad(swung(8, 2), { x: 500, y: 40, z: 0 }, false, 1 / 60, g, air)
    expect(offset(load)).toBe(0)
    expect(load.length).toBe(winchTuning.stowed)
  })
})

describe('the drum', () => {
  it('pays out while the key is held, down to all the line there is, and winds in when it is let go', () => {
    const out = run(stowedLoad(still), 12, 1 / 60, (load) => advanceLoad(load, still, true, 1 / 60, g, air))
    expect(out.length).toBe(winchTuning.maxLength)
    const back = run(out, 12, 1 / 60, (load) => advanceLoad(load, still, false, 1 / 60, g, air))
    expect(back.length).toBe(winchTuning.stowed)
  })

  it('sets the load down softly, and stops with a little loose line', () => {
    let hardest = 0
    const down = run(stowedLoad(still), 10, 1 / 60, (load) => {
      const next = advanceLoad(load, still, true, 1 / 60, g, floorAt(-5))
      hardest = Math.max(hardest, next.knock)
      return next
    })
    expect(hardest).toBeLessThan(1.2)
    expect(down.resting).toBe(true)
    expect(loadSpeed(down)).toBe(0)
    expect(down.length - lineOut(down)).toBeGreaterThan(winchTuning.slack - 0.1)
    // Standing on the ground it weighs nothing on her.
    expect(-down.pull.y).toBeLessThan(0.05)
  })
})

describe('knocks', () => {
  it('a hard one bounces the load and leaves it on the line', () => {
    const falling = { ...swung(8, 0), velocity: { x: 3, y: -6, z: 0 }, position: { x: 0, y: -4, z: 0 } }
    const load = run(falling, 1, 1 / 120, (at) => advanceLoad(at, still, false, 1 / 120, g, floorAt(-5), locked))
    expect(load.knock).toBeGreaterThan(5)
    expect(load.position.y).toBeGreaterThanOrEqual(-5 - 1e-9)
    expect(lineOut(load)).toBeLessThanOrEqual(8 + 1e-6)
  })

  it('stays where it is put on the ramp', () => {
    for (const id of ['stair-2', 'stair-3'] as const) {
      const { x, z } = sites[id]
      const anchor = { x, y: terrainHeight(x, z, terrainTuning) + 6, z }
      const world = { ground: loadGround(terrainTuning, anchor) }
      const down = run(stowedLoad(anchor), 7, 1 / 60, (load) => advanceLoad(load, anchor, true, 1 / 60, g, world))
      const later = run(down, 3, 1 / 60, (load) => advanceLoad(load, anchor, true, 1 / 60, g, world))
      expect(down.resting, id).toBe(true)
      expect(Math.hypot(later.position.x - down.position.x, later.position.z - down.position.z), id).toBeLessThan(0.01)
      expect(offset(later), id).toBeLessThan(1)
    }
  })
})

describe('an opening in the tube', () => {
  const { x, z } = sites['first-light']
  const rim = rimHeight(x, z, terrainTuning)
  const over = { x, y: rim + 4, z }
  const lowered = (anchor: Vec3, seconds = 9) =>
    run(stowedLoad(anchor), seconds, 1 / 60, (load) => advanceLoad(load, anchor, true, 1 / 60, g, { ground: loadGround(terrainTuning, anchor) }))

  it('takes a load in below the rim, hanging free', () => {
    const load = lowered(over)
    expect(load.position.y).toBeLessThan(rim - 5)
    expect(load.resting).toBe(false)
    expect(load.wall).toBe(false)
  })

  it('beside it, the plateau holds the load up', () => {
    const edge = [...Array(40).keys()].map((i) => x + 8 + i * 0.5).find((at) => overOpening(at, z, terrainTuning) > 3)!
    const load = lowered({ x: edge, y: rimHeight(edge, z, terrainTuning) + 4, z })
    expect(load.resting).toBe(true)
    expect(load.position.y).toBeCloseTo(rimHeight(load.position.x, load.position.z, terrainTuning), 1)
  })

  it('stops a load at the side of the shaft, and lets it out when she flies off', () => {
    let load = lowered(over)
    let touched = false
    let anchor: Vec3 = over
    for (let t = 0; t < 14; t += 1 / 60) {
      anchor = { ...over, x: over.x + Math.min(30, t * 3), y: over.y + Math.min(8, t) }
      load = advanceLoad(load, anchor, false, 1 / 60, g, { ground: loadGround(terrainTuning, anchor) })
      touched ||= load.wall
    }
    expect(touched).toBe(true)
    expect(load.position.y).toBeGreaterThan(rimHeight(load.position.x, load.position.z, terrainTuning) - 0.4)
  })
})

describe('flying with a load', () => {
  const flat = { height: () => 0, normal: () => ({ x: 0, y: 1, z: 0 }) }
  const heaviest = Math.max(cargoTuning.marker.mass * 2, cargoTuning.station.mass, cargoTuning.ear.mass * 3) + winchTuning.hookMass

  function fly(owned: string[], mass: number, seconds: number, stick: (t: number) => Partial<FlightInput>, start: Partial<FlightState> = {}, lowering = true) {
    const base = flightConfigFor(flightTuning, owned)
    let state = createFlightState({ position: { x: 0, y: 30, z: 0 }, airborne: true, rotorSpeed: 0.88, collective: 0.88, ...start })
    let accumulator = 0
    let load: WinchLoad | null = null
    const track: { t: number; state: FlightState; load: WinchLoad }[] = []
    for (let t = 0; t < seconds; t += 1 / 60) {
      const input: FlightInput = { ...zeroFlightInput(), controlMode: 'assisted', ...stick(t) }
      const step = advanceFlight(state, input, 1 / 60, accumulator, withLoad(base, load, mass), flat)
      state = step.state
      accumulator = step.accumulator
      const anchor = winchAnchor(state, axesFromQuat(state.orientation).up)
      load = advanceLoad(load ?? stowedLoad(anchor), anchor, lowering && t > 1, 1 / 60, g, floorAt(0))
      track.push({ t, state, load })
    }
    return track
  }

  it('hovers hands off as steadily as without one', () => {
    const bare = fly([], 0, 15, () => ({})).at(-1)!.state
    const { state, load } = fly([], heaviest, 15, () => ({})).at(-1)!
    expect(Math.abs(state.position.y - bare.position.y)).toBeLessThan(0.5)
    expect(Math.hypot(state.position.x - bare.position.x, state.position.z - bare.position.z)).toBeLessThan(0.5)
    expect(offset(load)).toBeLessThan(0.1)
  })

  it('swings out in a dash and settles a few seconds after a stop', () => {
    const track = fly([], heaviest, 16, (t) => ({ pitch: t < 5 ? 0 : t < 8 ? -1 : t < 10.2 ? 1 : 0, collective: t > 5 && t < 10.2 ? 1 : 0 }))
    const worst = Math.max(...track.map(({ load }) => offset(load)))
    expect(worst).toBeGreaterThan(1)
    expect(worst).toBeLessThan(4)
    expect(offset(track.at(-1)!.load)).toBeLessThan(0.35)
    expect(track.every(({ state }) => !state.crashed)).toBe(true)
  })

  it('leaves her thrust to lift off and climb: stock, on the way, and with everything heavy and stock blades', () => {
    const onTheWay = ['scoop-1', 'sampler-1', 'spectrometer', 'winch-1', 'backup-cell', 'battery-pack', 'legs-thick', 'scanner-1']
    const heavy = [...onTheWay, 'battery-dense', 'sample-box-1', 'sample-box-2', 'camera-2', 'solar-wide', 'charge-lead', 'gyro-1', 'legs-1', 'antenna-mast', 'antenna-power', 'fairing-1', 'light-1', 'radar-1']
    const hanging = { ...stowedLoad(still), pull: { x: 0, y: -g, z: 0 } }
    for (const [owned, least] of [[[], 1.17], [onTheWay, 1.1], [heavy, 1.065]] as const) {
      const loaded = withLoad(flightConfigFor(flightTuning, owned), hanging, heaviest)
      expect(loaded.thrustToWeight).toBeGreaterThan(least)
      expect(loaded.thrustToWeight).toBeGreaterThan(flightTuning.liftoffFactor)
      const track = fly([...owned], heaviest, 12, () => ({ collective: 1 }), { position: { x: 0, y: 0, z: 0 }, airborne: false, rotorSpeed: 0, collective: 0 })
      expect(track.at(-1)!.state.position.y, `${owned.length} upgrades`).toBeGreaterThan(6)
    }
  })

  it('costs a little more to hover, and nothing with the load on the ground', () => {
    const base = flightConfigFor(flightTuning, [])
    const hanging = { ...stowedLoad(still), pull: { x: 0, y: -g, z: 0 } }
    const share = withLoad(base, hanging, heaviest).hoverPowerWatts / base.hoverPowerWatts
    expect(share).toBeGreaterThan(1.04)
    expect(share).toBeLessThan(1.12)
    expect(withLoad(base, stowedLoad(still), heaviest).hoverPowerWatts).toBe(base.hoverPowerWatts)
  })

  it('lands and lifts off again with the load wound in', () => {
    const track = fly([], heaviest, 14, (t) => ({ collective: t < 5 ? -0.25 : t < 7 ? -1 : 1 }), { position: { x: 0, y: 1.5, z: 0 } }, false)
    expect(track.some(({ state }) => !state.airborne)).toBe(true)
    expect(track.every(({ state }) => !state.crashed)).toBe(true)
    expect(track.at(-1)!.state.position.y).toBeGreaterThan(3)
  })
})
