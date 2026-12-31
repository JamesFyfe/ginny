import { describe, expect, it } from 'vitest'
import { mapLayout, plan, roverRoutePlan, routeStops, type PlanPoint } from '../config/map.ts'
import { sites } from '../config/sites.ts'
import { depositsOf } from '../config/deposits.ts'
import { holdPoint, percyHolds } from '../config/holds.ts'
import missionsJson from '../content/missions.json'
import { roverPlacement, terrainTuning } from '../config/tuning.ts'
import { groundColor } from './groundColor.ts'
import { compileMap, craterPartAt, hillCover, openingEdge, tubeDatum, mapHeight, polygonDistance, quarryInset, resamplePolyline } from './map.ts'
import { missionById, missions } from './mission.ts'
import { lavaAt, lavaSample } from './lava.ts'
import { roverPoseAt, roverRoute } from './rover.ts'
import { surfaceHeight, terrainHeight } from './terrain.ts'
import { tubeSections } from './tube.ts'

/** Degrees the heading swings at b, going a → b → c. */
function turn(a: PlanPoint, b: PlanPoint, c: PlanPoint): number {
  const u = [b[0] - a[0], b[1] - a[1]]
  const v = [c[0] - b[0], c[1] - b[1]]
  const cos = (u[0] * v[0] + u[1] * v[1]) / (Math.hypot(u[0], u[1]) * Math.hypot(v[0], v[1]))
  return (Math.acos(Math.min(1, Math.max(-1, cos))) * 180) / Math.PI
}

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
    // No 5 m stretch steeper than about 17°, over ground nobody graded. The real rover is built for 30°.
    const samples = resamplePolyline(
      roverRoutePlan.map((point) => plan(point)),
      5,
    )
    for (let i = 1; i < samples.length; i += 1) {
      const a = samples[i - 1]
      const b = samples[i]
      const rise = mapHeight(b.x, b.z, mapLayout) - mapHeight(a.x, a.z, mapLayout)
      expect(Math.abs(rise) / Math.hypot(b.x - a.x, b.z - a.z)).toBeLessThan(0.3)
    }
  })

  it('keeps steep drops confined to the narrow strip below the crater’s crest', () => {
    const { at, floorRadius, radius } = mapLayout.quarry
    // Sweep the entire bowl, including where gullies used to end abruptly.
    for (let i = 0; i < 96; i++) {
      const angle = i * Math.PI / 48
      const sample = (r: number) => heightAt([at[0] + r * Math.cos(angle), at[1] + r * Math.sin(angle)])
      const crest = radius + quarryInset(at[0] + radius * Math.cos(angle), -at[1] - radius * Math.sin(angle), mapLayout)
      let maxStep = 0
      let previous = sample(floorRadius - 61)
      // Stop before the separate cliffs of the hills on the east side.
      const limit = radius + (Math.cos(angle) > 0.86 ? 30 : 120)
      for (let r = floorRadius - 60; r <= limit; r++) {
        const h = sample(r)
        const step = Math.abs(h - previous)
        if (r >= crest - 26 && r <= crest + 1) expect(step).toBeLessThan(3)
        else maxStep = Math.max(maxStep, step)
        previous = h
      }
      expect(maxStep, `angle ${angle}`).toBeLessThan(0.95)
    }
  })

  it('rounds into a ten-metre rocky face that runs straight into the rubble slope', () => {
    const { at, radius } = mapLayout.quarry
    let cliffs = 0, gentle = 0
    for (let i = 0; i < 96; i++) {
      const a = i * Math.PI / 48
      const x = at[0] + radius * Math.cos(a), z = -at[1] + radius * Math.sin(a)
      const offset = quarryInset(x, z, mapLayout)
      const height = (inset: number) => surfaceHeight(
        x + (offset - inset) * Math.cos(a), z + (offset - inset) * Math.sin(a), terrainTuning,
      )
      const profile = Array.from({ length: 32 }, (_, d) => height(d))
      const crest = Math.max(...profile.slice(0, 6))
      const descent = profile.map((y, i) => y - profile[i + 1]).slice(0, -1)
      const start = descent.findIndex(slope => slope > 1)
      const angle = Math.atan(Math.max(...descent)) * 180 / Math.PI
      if (angle < 58) gentle++
      if (start < 0 || angle < 60 || angle > 70) continue
      const fall = profile[start] - profile[start + 6]
      if (crest - height(-10) > 0.4 && fall > 8 && fall < 14) {
        // No horizontal shelf between the cliff and the upper apron.
        expect(profile[start + 6] - profile[start + 14]).toBeGreaterThan(1.6)
        cliffs++
      }
    }
    expect(cliffs).toBeGreaterThan(55)
    expect(gentle).toBeGreaterThan(4)
  })

  it('steepens the upper wall around most of the crater', () => {
    const { at, radius } = mapLayout.quarry
    let steep = 0
    for (let i = 0; i < 48; i++) {
      const a = i * Math.PI / 24
      const sample = (r: number) => heightAt([at[0] + r * Math.cos(a), at[1] + r * Math.sin(a)])
      for (let r = radius - 140; r < radius + 70; r += 5) {
        if (sample(r + 25) - sample(r) > 11) {
          steep++
          break
        }
      }
    }
    expect(steep).toBeGreaterThan(36)
  })

  it('places the small impact on the eastern floor', () => {
    const { at, floorRadius } = mapLayout.quarry
    const impact = mapLayout.craters.find(({ at: [x, y] }) =>
      x > at[0] + 100 && Math.hypot(x - at[0], y - at[1]) < floorRadius)!
    const [x, y] = impact.at
    for (const side of [-1, 1]) {
      expect(heightAt([x + side * impact.radius, y]) - heightAt(impact.at)).toBeGreaterThan(3)
    }
  })

  it('floors the crater with sand and low rubble, too small an impact to leave a peak', () => {
    const { at, floor } = mapLayout.quarry
    const heights: number[] = []
    for (let r = 0; r <= 90; r += 6) {
      for (let k = 0; k < 24; k += 1) heights.push(heightAt([at[0] + r * Math.cos(k * 0.262), at[1] + r * Math.sin(k * 0.262)]))
    }
    expect(Math.max(...heights)).toBeLessThan(floor + 8)
    expect(Math.min(...heights)).toBeGreaterThan(floor - 4)
    expect(Math.max(...heights) - Math.min(...heights)).toBeGreaterThan(2)
    // The oldest mud is still in place where the wall meets the floor.
    const { x, z } = sites['quarry-floor']
    expect(craterPartAt(x, z, mapLayout)).toBe('slope')
    expect(mapHeight(x, z, mapLayout) - floor).toBeGreaterThan(1)
    expect(mapHeight(x, z, mapLayout) - floor).toBeLessThan(8)
  })

  it('keeps the colour of exposed rock on the butte independent of elevation', () => {
    const rgb = new Float32Array(3)
    const normal = { x: -0.8, y: 0.6, z: 0 }
    const colourAt = (height: number) => {
      groundColor(-555, -644, normal, terrainTuning, rgb, 0, height)
      return [...rgb]
    }
    const base = colourAt(20)
    for (let h = 21; h < 110; h++) expect(colourAt(h)).toEqual(base)
  })

  it('descends into the southern sand without a raised edge around the volcano', () => {
    for (const x of [3800, 4100, 4400, 5000, 5600]) {
      let lowest = Infinity
      for (let z = -500; z <= 200; z += 10) {
        const height = terrainHeight(x, z, terrainTuning)
        lowest = Math.min(lowest, height)
        // The plain beyond the foot rolls a little.
        expect(height - lowest, `at ${x}, ${z}`).toBeLessThan(25)
      }
    }
  })

  it('keeps volcanic rock colour continuous across the cliff bedding elevations', () => {
    const rgb = new Float32Array(3)
    const normal = { x: -0.8, y: 0.6, z: 0 }
    let previous = 0
    for (let height = 550; height <= 580; height++) {
      groundColor(4400, -1500, normal, terrainTuning, rgb, 0, height)
      if (previous) expect(Math.abs(rgb[0] - previous)).toBeLessThan(0.002)
      previous = rgb[0]
    }
  })

  it('opens the summit bowl toward the western approach', () => {
    const { at: [x, y], craterRadius, top, craterDepth } = mapLayout.volcano
    const rimHeight = (direction: number) => {
      let highest = -Infinity
      for (let r = craterRadius; r <= craterRadius * 2; r += 4) {
        highest = Math.max(highest, heightAt([x + direction * r, y]))
      }
      return highest
    }
    const west = rimHeight(-1)
    expect(west).toBeGreaterThan(top - craterDepth)
    expect(rimHeight(1)).toBeGreaterThan(west + 20)
  })

  it('keeps the back wall of the crater in sight over the west lip', () => {
    const { at: [x, y], top, craterDepth } = mapLayout.volcano
    const highest = (dx: number, dy: number) => {
      let top = -Infinity
      for (let r = 120; r <= 420; r += 4) top = Math.max(top, heightAt([x + dx * r, y + dy * r]))
      return top
    }
    const lip = highest(-1, 0)
    // Low, but still a rim: it stands above the floor and falls away outside.
    expect(lip).toBeGreaterThan(top - craterDepth + 30)
    for (const [dx, dy] of [[1, 0], [0.7, 0.7], [0.7, -0.7], [0, 1]]) expect(highest(dx, dy)).toBeGreaterThan(lip + 80)
  })

  it('cuts ridges and gullies into the flank, but not round the landing ledges', () => {
    const { at: [x, y], ledges } = mapLayout.volcano
    // Metres of rise and fall along an arc round the vent, past a steady grade.
    const roughness = (r: number, from: number, to: number) => {
      const heights = Array.from({ length: 41 }, (_, i) => {
        const angle = from + ((to - from) * i) / 40
        return heightAt([x + Math.cos(angle) * r, y + Math.sin(angle) * r])
      })
      const off = heights.map((h, i) => h - (heights[0] + ((heights[40] - heights[0]) * i) / 40))
      return Math.max(...off) - Math.min(...off)
    }
    expect(roughness(700, 1.2, 2.2)).toBeGreaterThan(25)
    for (const ledge of ledges.slice(0, 4)) {
      const r = Math.hypot(ledge.at[0] - x, ledge.at[1] - y)
      const angle = Math.atan2(ledge.at[1] - y, ledge.at[0] - x)
      const half = 25 / r
      expect(roughness(r, angle - half, angle + half), ledge.name).toBeLessThan(6)
    }
  })

  it('leaves each landing ledge a short shelf at the height of the slope round it', () => {
    const { at: [x, y], ledges } = mapLayout.volcano
    for (const { name, at, top } of ledges.slice(0, 4)) {
      const r = Math.hypot(at[0] - x, at[1] - y)
      const [ux, uy] = [(at[0] - x) / r, (at[1] - y) / r]
      // Clear of the shelf, up and down the slope: the ledge lies about halfway between.
      const above = heightAt([at[0] - ux * 25, at[1] - uy * 25])
      const below = heightAt([at[0] + ux * 25, at[1] + uy * 25])
      expect(above, name).toBeGreaterThan(top + 5)
      expect(below, name).toBeLessThan(top - 5)
      expect(Math.abs((above + below) / 2 - top), name).toBeLessThan(5)
    }
  })

  it('lays lava on the lower north-west flank without steps where the lobes meet', () => {
    const flows = compileMap(mapLayout).volcano.lava
    const sample = lavaSample()
    let covered = 0
    let tallest = 0
    let steepest = 0
    let previous = 0
    for (let z = -2950; z <= -2380; z += 19) {
      for (let x = 3780; x <= 4450; x += 0.1) {
        lavaAt(x, z, flows, sample)
        if (x > 3780) steepest = Math.max(steepest, Math.abs(sample.height - previous))
        previous = sample.height
        if (sample.cover > 0.5) covered += 1.9
        tallest = Math.max(tallest, sample.height)
      }
    }
    expect(covered).toBeGreaterThan(60_000)
    expect(tallest).toBeLessThan(24)
    // Over ten centimetres: a steep broken edge, never a step.
    expect(steepest).toBeLessThan(0.6)
  })

  it('keeps the lava off the rover track, the climb and its ledges', () => {
    const flows = compileMap(mapLayout).volcano.lava
    const sample = lavaSample()
    for (const { at, radius } of mapLayout.volcano.ledges) {
      for (let a = 0; a < 6.28; a += 0.4) {
        lavaAt(at[0] + Math.cos(a) * radius, -at[1] + Math.sin(a) * radius, flows, sample)
        expect(sample.bed).toBe(0)
      }
    }
    // The old dusty sheet on the plateau is the one Percy crosses.
    const fresh = flows.filter((flow) => !flow.sheet)
    for (const [x, y] of roverRoutePlan) {
      lavaAt(x, -y, fresh, sample)
      expect(sample.bed).toBe(0)
    }
  })

  // Each feature is checked against its own numbers in the layout, so the layout can be retuned.
  it('builds each feature at the height the layout gives it', () => {
    const quarry = mapLayout.quarry
    expect(heightAt([quarry.at[0] + quarry.radius, quarry.at[1]])).toBeCloseTo(quarry.rim, 0)
    // The floor rolls by a few metres, landings included.
    const floor = mapHeight(sites['hematite-nodules'].x, sites['hematite-nodules'].z, mapLayout)
    expect(Math.abs(floor - quarry.floor)).toBeLessThan(3)

    for (const mesa of mapLayout.mesas) expect(heightAt(mesa.at)).toBeCloseTo(mesa.top, 0)

    const volcano = mapLayout.volcano
    expect(heightAt([volcano.at[0], volcano.at[1] - volcano.craterRadius])).toBeCloseTo(volcano.top, 0)
    const crater = heightAt([volcano.at[0] + volcano.ventRadius * 2, volcano.at[1]])
    expect(crater).toBeLessThan(volcano.top - volcano.craterDepth * 0.9)
    expect(heightAt(volcano.at)).toBeCloseTo(volcano.top - volcano.craterDepth - volcano.ventDepth, 0)
    for (const ledge of volcano.ledges) expect(heightAt(ledge.at), ledge.name).toBeCloseTo(ledge.top, 0)

    for (const light of mapLayout.skylights) expect(heightAt(light.at)).toBeCloseTo(mapLayout.tubeFloor, 0)
  })

  it('spreads the debris fan from the plateau to the shore without a step or a level road up it', () => {
    const [fan] = mapLayout.fans
    expect(heightAt(fan.head)).toBeGreaterThan(fan.top - 12)
    expect(heightAt(fan.toe)).toBeLessThan(fan.floor + 12)
    for (let east = -150; east <= 150; east += 10) {
      let previous = heightAt([east, 1000])
      for (let north = 1000.25; north <= 1400; north += 0.25) {
        const next = heightAt([east, north])
        expect(Math.abs(next - previous), `${east}, ${north}`).toBeLessThan(0.4)
        previous = next
      }
    }
  })

  it('leaves the ground under the route as rough as the ground beside it', () => {
    // Bumps against the average of the ground 6 m either way, along the drive and 40 m to each side of it.
    const bumps = (x: number, z: number) => Math.abs(
      terrainHeight(x, z, terrainTuning) - (terrainHeight(x - 6, z, terrainTuning) + terrainHeight(x + 6, z, terrainTuning)
        + terrainHeight(x, z - 6, terrainTuning) + terrainHeight(x, z + 6, terrainTuning)) / 4)
    const median = (values: number[]) => values.sort((a, b) => a - b)[Math.floor(values.length / 2)]
    const on: number[] = []
    const beside: number[] = []
    const track = resamplePolyline(roverRoutePlan.map(plan), 12).filter((p) => p.x > 2700)
    for (let i = 1; i < track.length; i += 1) {
      const [a, b] = [track[i - 1], track[i]]
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
      on.push(bumps(b.x, b.z))
      for (const side of [-40, 40]) beside.push(bumps(b.x - ((b.z - a.z) / length) * side, b.z + ((b.x - a.x) / length) * side))
    }
    expect(median(on)).toBeGreaterThan(median(beside) * 0.4)
  })

  it('keeps the lake approach gradual below the South Rim', () => {
    // Ten-metre rises along representative transects below the road.
    const map = compileMap(mapLayout)
    const cover = { cover: 0, dip: 0, from: 0, to: 0 }
    for (const x of [300, 600, 900, 1200, 1500]) {
      for (let north = 250; north < 1400 - x * 0.27; north += 10) {
        // The layered hills stand on the slope and have their own cliffs.
        if (hillCover(x, -north, map, cover).cover > 0 || hillCover(x, -north - 10, map, cover).cover > 0) continue
        const rise = heightAt([x, north + 10]) - heightAt([x, north])
        expect(Math.abs(rise), `shore at ${x}, ${north}`).toBeLessThan(10)
      }
    }
  })

  it('drains through the canyon entrance onto the lake bed and climbs to the plateau above the falls', () => {
    for (let x = -360; x <= 100; x += 5) {
      expect(heightAt([x, 1560 + 0.21 * (x + 360)])).toBeLessThan(21)
    }
    const { stations } = mapLayout.canyons[0]
    let previous = heightAt([1640, 1990])
    for (const station of stations.filter((s) => s.at[0] > 1640)) {
      const height = heightAt(station.at)
      expect(height).toBeGreaterThan(previous)
      expect(height - previous).toBeLessThan(65)
      previous = height
    }
  })

  it('leaves a narrow low channel between rising rubble banks', () => {
    for (const [east, north] of [[300, 1770], [480, 1840], [700, 1800]]) {
      const bed = heightAt([east, north])
      for (const side of [-1, 1]) {
        expect(heightAt([east, north + side * 8])).toBeCloseTo(bed, 0)
        const toe = heightAt([east, north + side * 35])
        expect(toe).toBeGreaterThan(bed + 3)
        expect(heightAt([east, north + side * 65])).toBeGreaterThan(toe + 4)
      }
    }
  })

  it('preserves the slope across former canyon landing and sampling pads', () => {
    const banks = [
      [150, 1710], [130, 1690], [480, 1765], [835, 1880],
      [600, 1840], [760, 1860], [1555, 1990], [1555, 1970],
    ]
    for (const [x, north] of banks) {
      const heights = [heightAt([x, north - 4]), heightAt([x, north]), heightAt([x, north + 4])]
      expect(Math.max(...heights) - Math.min(...heights), `${x}, ${north}`).toBeGreaterThan(0.1)
    }
  })

  it('carves each canyon floor to its stations, below its rims', () => {
    for (const canyon of mapLayout.canyons) {
      const axis = canyon.axis === 'east' ? 0 : 1
      let previous = -Infinity
      for (const station of canyon.stations) {
        expect(station.at[axis]).toBeGreaterThan(previous)
        expect(station.rimHalfWidth).toBeGreaterThan(station.halfWidth)
        previous = station.at[axis]
        expect(Math.abs(heightAt(station.at) - station.floor), `${canyon.name} at ${station.at}`).toBeLessThan(1)
        expect(station.rim).toBeGreaterThan(station.floor)
      }
    }
  })

  it('keeps falling along the river from the high ground above the springs to the lake', () => {
    const { stations } = mapLayout.canyons[0]
    for (let i = 1; i < stations.length; i += 1) expect(stations[i].floor).toBeGreaterThanOrEqual(stations[i - 1].floor)
    const valley = stations.filter((station) => station.at[0] > 1740)
    // The east valley above the falls, well past the springs, that the lava buried.
    expect(valley.at(-1)!.at[0]).toBeGreaterThan(sites.sinter.x + 300)
    for (const vent of mapLayout.mounds.filter((mound) => mound.tint)) {
      const drop = heightAt(vent.at) - vent.height - Math.min(...valley.map((station) => (Math.abs(station.at[0] - vent.at[0]) < 110 ? station.floor : Infinity)))
      expect(drop, `${vent.at}`).toBeGreaterThan(5)
    }
  })

  it('forks into two arms, each cut half as deep as the canyon and rising over a kilometre to a river bed', () => {
    const trunk = mapLayout.canyons[0].stations
    const pool = trunk.find((station) => station.at[0] === 1560)!
    const deep = pool.rim - pool.floor
    const arms = [
      trunk.filter((station) => station.at[0] >= 1750),
      mapLayout.canyons.find((canyon) => canyon.name === 'North arm')!.stations.filter((station) => station.at[1] >= 2190),
    ]
    for (const arm of arms) {
      const depths = arm.map(({ at, floor }) => {
        // The ground really is that far below the plain.
        expect(Math.abs(heightAt(at) - floor), `${at}`).toBeLessThan(1)
        return 291 - floor
      })
      expect(depths[0] / deep).toBeGreaterThan(0.45)
      expect(depths[0] / deep).toBeLessThan(0.75)
      expect(depths.at(-1)!).toBeLessThan(10)
      for (let i = 1; i < depths.length; i += 1) {
        const run = Math.hypot(arm[i].at[0] - arm[i - 1].at[0], arm[i].at[1] - arm[i - 1].at[1])
        expect(depths[i], `${arm[i].at}`).toBeLessThan(depths[i - 1])
        expect((depths[i - 1] - depths[i]) / run, `${arm[i].at}`).toBeLessThan(0.21)
      }
      const length = arm.reduce((sum, { at }, i) => (i ? sum + Math.hypot(at[0] - arm[i - 1].at[0], at[1] - arm[i - 1].at[1]) : 0), 0)
      expect(length).toBeGreaterThan(950)
    }
  })

  it('stays as high behind the volcano as in front of it, out to the haze', () => {
    for (const [x, north] of [[7000, 1700], [7800, 1700], [6800, 3000], [5000, 4000], [6500, 600], [7900, 3000]]) {
      expect(terrainHeight(x, -north, terrainTuning), `${x}, ${north}`).toBeGreaterThan(270)
    }
  })

  it('runs the last lava round the hills in its way, over the river valley, and leaves the springs clear', () => {
    const map = compileMap(mapLayout)
    const [sheet] = map.volcano.lava
    const sample = lavaSample()
    const on = (x: number, north: number) => {
      lavaAt(x, -north, [sheet], sample)
      return sample.cover
    }
    const inside = mapLayout.hills.filter(({ at }) => on(at[0] + 160, at[1]) > 0.9 && on(at[0] - 160, at[1]) > 0.9)
    expect(inside.length).toBeGreaterThan(0)
    for (const { at } of inside) expect(on(at[0], at[1]), `${at}`).toBe(0)
    for (const vent of mapLayout.mounds.filter((mound) => mound.tint)) expect(on(vent.at[0], vent.at[1])).toBe(0)
    const [x, north] = mapLayout.canyons[0].stations.at(-1)!.at
    expect(on(x + 150, north)).toBeGreaterThan(0.9)
    // Its edge is a bank a few metres high.
    expect(on(sites.polygons.x, -sites.polygons.z)).toBe(0)
    const edge = Array.from({ length: 80 }, (_, i) => heightAt([sites.polygons.x + 60 + i, -sites.polygons.z]))
    expect(Math.max(...edge) - Math.min(...edge)).toBeGreaterThan(4)
    expect(Math.max(...edge) - Math.min(...edge)).toBeLessThan(16)
  })

  it('has no step anywhere across the plateau, the canyon and the volcano', () => {
    // Lines the length of the map. Two points 2 mm apart are never far apart in height.
    for (let north = 420; north < 3000; north += 215) {
      let before = heightAt([-1500, north])
      for (let x = -1499; x < 6400; x += 1) {
        const next = heightAt([x, north])
        if (Math.abs(next - before) > 1.5) {
          let [a, b, low, high] = [x - 1, x, before, next]
          while (b - a > 0.002) {
            const mid = (a + b) / 2
            const at = heightAt([mid, north])
            if (Math.abs(at - low) > Math.abs(high - at)) [b, high] = [mid, at]
            else [a, low] = [mid, at]
          }
          // The cave's walls and the skylights are sheer.
          if (openingEdge(a, -north, compileMap(mapLayout)) > 8) expect(Math.abs(high - low), `${a.toFixed(1)}, ${north}`).toBeLessThan(0.3)
        }
        before = next
      }
    }
  })

  it('keeps the whole drive about 8 km long', () => {
    const metres = roverRoutePlan.reduce((sum, [x, y], i) => (i ? sum + Math.hypot(x - roverRoutePlan[i - 1][0], y - roverRoutePlan[i - 1][1]) : 0), 0)
    expect(metres).toBeGreaterThan(7000)
    expect(metres).toBeLessThan(8100)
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
  it('keeps Percy off side slopes the whole way', () => {
    // Roll over the wheel track, every metre of the drive, corners rounded. The first drive once clipped the hill
    // beside the pad, and the scarp foot tilted Percy 40 degrees.
    const track = 1.1
    for (let s = 0; s <= roverRoute.cumulative.at(-1)!; s += 1) {
      const { x, z, yaw } = roverPoseAt(s)
      const acrossX = Math.cos(yaw) * track
      const acrossZ = -Math.sin(yaw) * track
      const left = terrainHeight(x - acrossX, z - acrossZ, terrainTuning)
      const right = terrainHeight(x + acrossX, z + acrossZ, terrainTuning)
      const roll = (Math.atan(Math.abs(left - right) / (2 * track)) * 180) / Math.PI
      expect(roll, `side slope at ${x.toFixed(0)}, ${(-z).toFixed(0)}`).toBeLessThan(9)
    }
  })

  it('parks Percy level on the crater lip, with the floor in view from its mast', () => {
    const lip = plan(routeStops[2].at)
    const { at, floor } = mapLayout.quarry
    const middle = plan(at)
    const ground = terrainHeight(lip.x, lip.z, terrainTuning)
    for (const [dx, dz] of [[4, 0], [-4, 0], [0, 4], [0, -4]]) {
      expect(Math.abs(terrainHeight(lip.x + dx, lip.z + dz, terrainTuning) - ground)).toBeLessThan(0.7)
    }
    // The drop starts within 25 m of the wheels.
    const reach = Math.hypot(middle.x - lip.x, middle.z - lip.z)
    const toward = (d: number) => ({ x: lip.x + ((middle.x - lip.x) * d) / reach, z: lip.z + ((middle.z - lip.z) * d) / reach })
    const past = toward(25)
    expect(ground - terrainHeight(past.x, past.z, terrainTuning)).toBeGreaterThan(8)
    // Nothing between a 2 m mast and the crater floor.
    const target = toward(reach - 120)
    for (let d = 2; d < reach - 125; d += 2) {
      const p = toward(d)
      const sight = ground + 2 + ((floor - ground - 2) * d) / (reach - 120)
      expect(terrainHeight(p.x, p.z, terrainTuning), `sight line ${d} m out`).toBeLessThan(sight)
    }
    expect(terrainHeight(target.x, target.z, terrainTuning)).toBeLessThan(floor + 8)
  })

  it('never doubles back, from the first leg off the pad', () => {
    // The sharpest is where it parks on the crater's lip: in from the hills, then along the edge.
    for (let i = 1; i < roverRoutePlan.length - 1; i += 1) {
      const at = roverRoutePlan[i]
      expect(turn(roverRoutePlan[i - 1], at, roverRoutePlan[i + 1]), `turn at ${at}`).toBeLessThan(at[0] === routeStops[2].at[0] ? 110 : 100)
    }
    const stops: PlanPoint[] = [[0, 0], ...routeStops.map((stop) => stop.at)]
    for (let i = 1; i < stops.length - 1; i += 1) {
      expect(turn(stops[i - 1], stops[i], stops[i + 1]), routeStops[i - 1].name).toBeLessThan(90)
    }
  })

  it('puts stop 1 on the way to the hills, about 360 m north-west of the pad and 375 m short of them', () => {
    const first = roverRoutePlan.findIndex((point) => point[0] === routeStops[0].at[0] && point[1] === routeStops[0].at[1])
    expect(first).toBeGreaterThan(0)
    const [east, north] = routeStops[0].at
    expect(Math.hypot(east, north)).toBeGreaterThan(300)
    expect(Math.hypot(east, north)).toBeLessThan(380)
    expect(east).toBeLessThan(0)
    expect(north).toBeGreaterThan(0)
    const knolls = roverRoutePlan.findIndex((point) => point[0] === routeStops[1].at[0] && point[1] === routeStops[1].at[1])
    let drive = 0
    for (let i = first + 1; i <= knolls; i += 1) drive += Math.hypot(roverRoutePlan[i][0] - roverRoutePlan[i - 1][0], roverRoutePlan[i][1] - roverRoutePlan[i - 1][1])
    expect(drive).toBeGreaterThan(340)
    expect(drive).toBeLessThan(420)
  })

  it('sends Percy north round the butte, with the fracture pavement on the south side', () => {
    const butte = mapLayout.mesas.find((mesa) => mesa.eastRadius)!
    // Tall enough to hide the way west from Percy at its foot.
    expect(heightAt(butte.at) - heightAt([butte.at[0], butte.at[1] + butte.radius * 1.4])).toBeGreaterThan(25)
    const knolls = roverRoutePlan.findIndex((point) => point[0] === routeStops[1].at[0] && point[1] === routeStops[1].at[1])
    const rim = roverRoutePlan.findIndex((point) => point[0] === routeStops[2].at[0] && point[1] === routeStops[2].at[1])
    const around = roverRoutePlan.slice(knolls + 1, rim)
    // The approach and descent run alongside the cliffs. The crossing itself
    // must stay north of the full apron, including between route vertices.
    const pass = resamplePolyline(around.map(plan), 3)
    const crossing = pass.filter((p) => Math.abs(p.x - butte.at[0]) < 45)
    expect(crossing.length).toBeGreaterThan(20)
    for (const p of crossing) expect(-p.z).toBeGreaterThan(butte.at[1] + butte.radius)
    expect(butte.radius * 2).toBeCloseTo(552)
    expect(butte.top).toBeGreaterThan(95)
    expect(Math.abs(sites['route-south'].z - sites['route-north'].z)).toBeGreaterThan(550)
    const pavement = compileMap(mapLayout).fracture.poly
    const south = sites['route-south']
    expect(polygonDistance(south.x, south.z, pavement.points)).toBeLessThan(0)
    // Multiple wheelbase-length steps across each southern traverse, even
    // though the bedrock remains low compared with the cliff behind it.
    for (const dz of [-15, 0, 15]) {
      let obstacles = 0
      for (let x = south.x - 40; x < south.x + 40; x += 2) {
        const h = mapHeight(x, south.z + dz, mapLayout)
        expect(h).toBeLessThan(32)
        if (Math.abs(mapHeight(x + 2, south.z + dz, mapLayout) - h) > 0.5) obstacles++
      }
      expect(obstacles).toBeGreaterThan(6)
    }
  })
})

describe('stop 1 sites', () => {
  it('sits near where Percy waits for its mission', () => {
    for (const id of ['black-beads', 'the-black-boulder', 'lines-in-the-sand', 'black-sand'] as const) {
      const hold = percyHolds[id]
      const at = holdPoint(hold.stop, hold.at)
      for (const [index, shot] of missionsJson.find((mission) => mission.id === id)!.shots.entries()) {
        // A sample from any patch: the one laid out for it.
        const { patch } = missionById(missions, id)!.shots[index]
        const site = patch ? depositsOf(patch).find((deposit) => deposit.site)! : sites[(shot as { site: keyof typeof sites }).site]
        const reach = id === 'the-black-boulder' ? 160 : 130
        expect(Math.hypot(site.x - at.x, site.z - at.z), `${id}: ${site.id}`).toBeLessThan(reach)
      }
    }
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
    const pad = ['first-hop', 'ventifacts', 'tracks-1', 'tracks-2'] as const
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
})

describe('The lava tube', () => {
  const tube = mapLayout.tube
  const along = (a: PlanPoint, b: PlanPoint, t: number) => plan([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t])

  it('keeps a flyable floor and an intact plateau between the skylights', () => {
    expect(tube.floor).toBe(mapLayout.tubeFloor)
    for (let i = 2; i < tube.points.length - 1; i++) {
      const mid = along(tube.points[i - 1], tube.points[i], 0.5)
      const base = tubeDatum(mid.z, compileMap(mapLayout).tube)
      expect(Math.abs(terrainHeight(mid.x, mid.z, terrainTuning) - base)).toBeLessThan(0.75)
      expect(terrainHeight(mid.x, mid.z, terrainTuning, true)).toBeGreaterThan(base + 10)
    }
  })

  it('has two small skylights, a covered ice site and an open downhill outlet', () => {
    const map = compileMap(mapLayout)
    expect(map.skylights).toHaveLength(2)
    for (const { p, radius } of map.skylights) {
      expect(radius).toBeLessThan(tube.halfWidth)
      expect(openingEdge(p.x, p.z, map)).toBeLessThan(-4)
    }
    const ice = sites['dim-eye']
    expect(surfaceHeight(ice.x, ice.z, terrainTuning)).toBeGreaterThan(tube.ceiling)
    const lip = map.tube.points[1]
    for (let down = 0; down < 65; down += 2) {
      const ground = terrainHeight(lip.x, lip.z + down, terrainTuning)
      expect(surfaceHeight(lip.x, lip.z + down, terrainTuning)).toBeCloseTo(ground, 4)
      expect(surfaceHeight(lip.x, lip.z + down, terrainTuning)).toBeLessThan(tube.floor - 40)
    }
  })

  it('seals the arch to the surface along the interpolated edges of all three openings', () => {
    const map = compileMap(mapLayout)
    const openings = [map.tube.points[1], ...map.skylights.map(s => s.p)]
    const crossings = openings.map(() => 0)
    for (const { surface, ceiling, floor } of tubeSections(terrainTuning)) {
      expect(ceiling.positions.every(Number.isFinite)).toBe(true)
      expect(ceiling.indices).toEqual(surface.indices.slice().reverse())
      const grid = floor.positions.length / 3
      for (let i = grid; i < surface.positions.length / 3; i++) {
        const [x, y, z] = surface.positions.slice(i * 3, i * 3 + 3)
        expect(ceiling.positions.slice(i * 3, i * 3 + 3)).toEqual(new Float32Array([x, y, z]))
        const at = openings.findIndex(p => Math.hypot(x - p.x, z - p.z) < 16)
        expect(at).toBeGreaterThanOrEqual(0)
        crossings[at]++
      }
      const interior = new Set<number>()
      for (let i = 0; i < grid; i++) {
        if (openingEdge(surface.positions[i * 3], surface.positions[i * 3 + 2], map) < 0) interior.add(i)
      }
      expect(surface.indices.some(v => interior.has(v))).toBe(false)
    }
    for (const count of crossings) expect(count).toBeGreaterThan(20)
  })

  it('ends at the cave-in: the floor rises to the roof', () => {
    const end = plan(tube.points[tube.points.length - 1])
    expect(terrainHeight(end.x, end.z, terrainTuning)).toBeGreaterThan(tube.ceiling)
    expect(openingEdge(end.x, end.z, compileMap(mapLayout))).toBeGreaterThan(0)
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
        expect(Math.hypot(point.x - a.x - dx * t, point.z - a.z - dz * t)).toBeGreaterThan(tube.halfWidth + tube.wall + 15)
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
