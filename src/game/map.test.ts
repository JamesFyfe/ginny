import { describe, expect, it } from 'vitest'
import { mapLayout, plan, roverRoutePlan, routeStops } from '../config/map.ts'
import { roverPlacement } from '../config/tuning.ts'
import { mapHeight, polygonDistance, resamplePolyline } from './map.ts'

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
