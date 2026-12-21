import { describe, expect, it } from 'vitest'
import { mapLayout, plan, roverRoutePlan, routeStops, type PlanPoint } from '../config/map.ts'
import { sites } from '../config/sites.ts'
import { roverPlacement, terrainTuning } from '../config/tuning.ts'
import upgradesJson from '../content/upgrades.json'
import { radioTuning } from '../config/radio.ts'
import { mapHeight, polygonDistance, resamplePolyline } from './map.ts'
import { terrainHeight } from './terrain.ts'
import { tubeRoof, tubeRoofObstacles, underTubeRoof } from './tube.ts'

/** Degrees the heading swings at b, going a → b → c. */
function turn(a: PlanPoint, b: PlanPoint, c: PlanPoint): number {
  const u = [b[0] - a[0], b[1] - a[1]]
  const v = [c[0] - b[0], c[1] - b[1]]
  const cos = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]))
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI
}

const stop1 = plan(routeStops[0].at)
const fromStop1 = (site: { x: number; z: number }) => Math.hypot(site.x - stop1.x, site.z - stop1.z)

function heightAt(point: readonly [number, number]): number {
  const { x, z } = plan(point)
  return mapHeight(x, z, mapLayout)
}

describe('map layout', () => {
  it('puts the pad at the start of the route, on the flats', () => {
    expect(plan(roverRoutePlan[0])).toEqual({ x: 0, z: 0 })
    expect(mapHeight(0, 0, mapLayout)).toBe(0)
    expect(mapHeight(roverPlacement.x, roverPlacement.z, mapLayout)).toBe(0)
  })

  it('holds the whole route', () => {
    const { minX, maxX, minZ, maxZ } = mapLayout.bounds
    for (const point of roverRoutePlan) {
      const { x, z } = plan(point)
      expect(x).toBeGreaterThan(minX)
      expect(x).toBeLessThan(maxX)
      expect(z).toBeGreaterThan(minZ)
      expect(z).toBeLessThan(maxZ)
    }
  })

  it('has a route Percy can drive', () => {
    // No 5 m stretch steeper than about 14°, the Stair included.
    const samples = resamplePolyline(
      roverRoutePlan.map((point) => plan(point)),
      5,
    )
    for (let i = 1; i < samples.length; i += 1) {
      const a = samples[i - 1]
      const b = samples[i]
      const rise = mapHeight(b.x, b.z, mapLayout) - mapHeight(a.x, a.z, mapLayout)
      expect(Math.abs(rise) / Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(0.25)
    }
  })

  // Each feature is checked against its own numbers in the layout, so the layout can be retuned.
  it('builds each feature at the height the layout gives it', () => {
    const quarry = mapLayout.quarry
    expect(heightAt([quarry.at[0] + quarry.radius, quarry.at[1]])).toBeCloseTo(quarry.rim, 0)
    expect(heightAt(quarry.at)).toBeCloseTo(quarry.floor, 0)

    for (const mesa of mapLayout.mesas) expect(heightAt(mesa.at)).toBeCloseTo(mesa.top, 0)

    const volcano = mapLayout.volcano
    expect(heightAt([volcano.at[0], volcano.at[1] - volcano.craterRadius])).toBeCloseTo(volcano.top, 0)
    const crater = heightAt([volcano.at[0] + volcano.ventRadius * 2, volcano.at[1]])
    expect(crater).toBeLessThan(volcano.top - volcano.craterDepth * 0.9)
    expect(heightAt(volcano.at)).toBeCloseTo(volcano.top - volcano.craterDepth - volcano.ventDepth, 0)
    for (const ledge of volcano.ledges) expect(heightAt(ledge.at), ledge.name).toBeCloseTo(ledge.top, 0)

    for (const light of mapLayout.skylights) expect(heightAt(light.at)).toBeCloseTo(mapLayout.tubeFloor, 0)

    for (const ramp of mapLayout.ramps) {
      ramp.points.forEach((point, index) => expect(heightAt(point)).toBeCloseTo(ramp.levels[index], 0))
    }
  })

  it('carves each canyon floor to its stations, below its rims', () => {
    for (const canyon of mapLayout.canyons) {
      for (const station of canyon.stations) {
        // The Temple stands on the centreline, so stations under a butte are skipped.
        const underButte = mapLayout.mesas.some(
          (mesa) => Math.hypot(mesa.at[0] - station.at[0], mesa.at[1] - station.at[1]) < mesa.radius,
        )
        if (underButte) continue
        // Troughs such as Inlet Wash may dip a little into the floor where they meet it.
        expect(Math.abs(heightAt(station.at) - station.floor), `${canyon.name} at ${station.at}`).toBeLessThan(1)
        expect(station.rim).toBeGreaterThan(station.floor)
      }
    }
  })

  it('names every stop at a point on the route', () => {
    const route = resamplePolyline(
      roverRoutePlan.map((point) => plan(point)),
      2,
    )
    for (const stop of routeStops) {
      const at = plan(stop.at)
      const nearest = Math.min(...route.map((point) => Math.hypot(point.x - at.x, point.z - at.z)))
      expect(nearest).toBeLessThan(2)
    }
  })
})

describe('route shape', () => {
  it('never doubles back, from the first leg off the pad', () => {
    // The Stair is the one switchback: a ramp that climbs back west up the scarp face (docs/map.md).
    const stair = mapLayout.ramps[0].points
    for (let i = 1; i < roverRoutePlan.length - 1; i += 1) {
      const at = roverRoutePlan[i]
      if (stair.slice(0, 2).some((point) => point[0] === at[0] && point[1] === at[1])) continue
      expect(turn(roverRoutePlan[i - 1], at, roverRoutePlan[i + 1]), `turn at ${at}`).toBeLessThan(100)
    }
    const stops: PlanPoint[] = [[0, 0], ...routeStops.map((stop) => stop.at)]
    for (let i = 1; i < stops.length - 1; i += 1) {
      expect(turn(stops[i - 1], stops[i], stops[i + 1]), routeStops[i - 1].name).toBeLessThan(90)
    }
  })

  it('puts stop 1 on the way to the Knolls, about 530 m north-west of the pad and 285 m short of them', () => {
    expect(roverRoutePlan[1]).toEqual(routeStops[0].at)
    const [east, north] = routeStops[0].at
    expect(Math.hypot(east, north)).toBeGreaterThan(480)
    expect(Math.hypot(east, north)).toBeLessThan(580)
    expect(east).toBeLessThan(0)
    expect(north).toBeGreaterThan(0)
    const knolls = roverRoutePlan.findIndex((point) => point[0] === routeStops[1].at[0] && point[1] === routeStops[1].at[1])
    let drive = 0
    for (let i = 2; i <= knolls; i += 1) drive += Math.hypot(roverRoutePlan[i][0] - roverRoutePlan[i - 1][0], roverRoutePlan[i][1] - roverRoutePlan[i - 1][1])
    expect(drive).toBeGreaterThan(250)
    expect(drive).toBeLessThan(320)
  })
})

describe('stop 1 sites', () => {
  it('keeps each one its distance from the stop', () => {
    expect(fromStop1(sites.spherules)).toBeCloseTo(65, -1)
    expect(fromStop1(sites['pedestal-crater'])).toBeCloseTo(150, -1)
    expect(fromStop1(sites['float-rock'])).toBeCloseTo(190, -1)
  })

  // The float rock and the grains are drawn from the sites themselves (SiteFeatures).
  it('builds the hummock and the pedestal crater where the sites are', () => {
    const crater = mapLayout.craters.find((item) => item.pedestal)!
    expect(plan(crater.at)).toEqual({ x: sites['pedestal-crater'].x, z: sites['pedestal-crater'].z })
    const spherules = sites.spherules
    // The hummock just north of the patch.
    expect(mapLayout.mounds.some((mound) => Math.hypot(plan(mound.at).x - spherules.x, plan(mound.at).z - (spherules.z - 25)) < 12)).toBe(true)
  })

  it('stays clear of the pad missions and the crater chain', () => {
    const pad = ['first-hop', 'ventifacts', 'tracks-1', 'tracks-2', 'tracks-3'] as const
    const chain = mapLayout.craters.slice(0, 5)
    for (const id of ['spherules', 'pedestal-crater', 'float-rock'] as const) {
      const site = sites[id]
      for (const other of pad) expect(Math.hypot(site.x - sites[other].x, site.z - sites[other].z), `${id} / ${other}`).toBeGreaterThan(100)
      for (const crater of chain) {
        const at = plan(crater.at)
        expect(Math.hypot(site.x - at.x, site.z - at.z), id).toBeGreaterThan(crater.radius * 2.2 + 50)
      }
    }
  })

  it('sends the Secondary chain past stock radio range from Silt Flats', () => {
    const antenna = upgradesJson.find((item: { id: string }) => item.id === 'antenna-mast') as { effects: { radioRangeMetres: number } }
    const mastRange = radioTuning.maxRangeMetres + antenna.effects.radioRangeMetres
    const chain = mapLayout.craters.slice(0, 5).map((crater) => plan(crater.at))
    for (const id of ['chain-1', 'chain-2'] as const) {
      expect(chain.some((at) => at.x === sites[id].x && at.z === sites[id].z), id).toBe(true)
    }
    expect(fromStop1(sites['chain-1'])).toBeGreaterThan(radioTuning.maxRangeMetres)
    expect(fromStop1(sites['chain-2'])).toBeGreaterThan(radioTuning.maxRangeMetres)
    expect(fromStop1(sites['chain-1'])).toBeLessThan(mastRange)
    expect(fromStop1(sites['chain-2'])).toBeLessThan(mastRange)
  })
})

describe('Umbra Tube', () => {
  const tube = mapLayout.tube
  const along = (a: PlanPoint, b: PlanPoint, t: number) => plan([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])

  it('cuts its floor to the tube floor, under a roof, between the skylights', () => {
    expect(tube.floor).toBe(mapLayout.tubeFloor)
    for (let i = 1; i < tube.points.length - 1; i += 1) {
      const mid = along(tube.points[i - 1], tube.points[i], 0.5)
      expect(terrainHeight(mid.x, mid.z, terrainTuning)).toBeCloseTo(tube.floor, 0)
      expect(underTubeRoof(mid.x, mid.z, mapLayout)).toBe(true)
    }
    for (const piece of tubeRoof(mapLayout)) {
      expect(piece.y - piece.halfHeight).toBeCloseTo(tube.ceiling, 6)
      expect(piece.halfWidth).toBeGreaterThan(tube.halfWidth + tube.wall)
    }
    expect(tubeRoofObstacles(mapLayout).length).toBe(tubeRoof(mapLayout).length)
  })

  it('leaves each skylight open to the sky', () => {
    for (const light of mapLayout.skylights) {
      const at = plan(light.at)
      expect(underTubeRoof(at.x, at.z, mapLayout), light.name).toBe(false)
    }
  })

  it('roofs the trench all along, so nothing between skylights is open', () => {
    for (let i = 1; i < tube.points.length; i += 1) {
      for (let t = 0; t <= 1; t += 0.02) {
        const at = along(tube.points[i - 1], tube.points[i], t)
        const open = mapLayout.skylights.some((light) => {
          const c = plan(light.at)
          return Math.hypot(at.x - c.x, at.z - c.z) < light.radius
        })
        if (open) continue
        for (const side of [-1, 0, 1]) {
          const a = tube.points[i - 1]
          const b = tube.points[i]
          const length = Math.hypot(b[0] - a[0], b[1] - a[1])
          const nx = ((b[1] - a[1]) / length) * (tube.halfWidth + tube.wall) * side
          const nz = ((b[0] - a[0]) / length) * (tube.halfWidth + tube.wall) * side
          expect(underTubeRoof(at.x + nx, at.z + nz, mapLayout), `${at.x},${at.z}`).toBe(true)
        }
      }
    }
  })

  it('ends at the choke: the floor rises to the roof', () => {
    const end = plan(tube.points[tube.points.length - 1])
    expect(terrainHeight(end.x, end.z, terrainTuning)).toBeGreaterThan(tube.ceiling)
    expect(underTubeRoof(end.x, end.z, mapLayout)).toBe(true)
  })

  it('keeps Percy off the trench', () => {
    const route = resamplePolyline(
      roverRoutePlan.map((point) => plan(point)),
      2,
    )
    const centre = tube.points.map((point) => plan(point))
    for (const point of route) {
      for (let i = 1; i < centre.length; i += 1) {
        const a = centre[i - 1]
        const b = centre[i]
        const dx = b.x - a.x
        const dz = b.z - a.z
        const t = Math.min(1, Math.max(0, ((point.x - a.x) * dx + (point.z - a.z) * dz) / (dx * dx + dz * dz)))
        expect(Math.hypot(point.x - a.x - dx * t, point.z - a.z - dz * t)).toBeGreaterThan(tube.roofHalfWidth + 15)
      }
    }
  })
})

describe('polygon distance', () => {
  it('is negative inside and positive outside', () => {
    const square = [
      { x: 0, z: 0 },
      { x: 10, z: 0 },
      { x: 10, z: 10 },
      { x: 0, z: 10 },
    ]
    expect(polygonDistance(5, 5, square)).toBeCloseTo(-5)
    expect(polygonDistance(15, 5, square)).toBeCloseTo(5)
  })
})
