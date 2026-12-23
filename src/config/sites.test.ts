import { describe, expect, it } from 'vitest'
import { mineralShade, furrowShade, trackShade } from '../game/siteGround.ts'
import { withFixedRocks } from '../game/obstacles.ts'
import { scatterRocks, type RockKeepOut } from '../game/rocks.ts'
import { terrainHeight, terrainNormal } from '../game/terrain.ts'
import { mapLayout, plan, roverRoutePlan } from './map.ts'
import { rockKeepOuts } from './keepOuts.ts'
import { deposits } from './deposits.ts'
import { rockAssets } from './rocks.ts'
import {
  dustDevilTracks,
  floatRockInstance,
  landingSites,
  plainTrackAnchors,
  plainTracks,
  siteKeepOuts,
  siteRockRadius,
  outcropVentifactRocks,
  siteRocks,
  siteScatters,
  boulderTrack,
  trackBoulder,
  siteStains,
  sites,
  spheruleStains,
  ventifactRocks,
} from './sites.ts'
import { terrainTuning } from './tuning.ts'

const allSites = Object.values(sites)

function maxSlopeDeg(x: number, z: number, radius: number): number {
  let worst = 0
  for (let ring = 0; ring <= 4; ring += 1) {
    const r = (radius * ring) / 4
    const steps = ring === 0 ? 1 : 24
    for (let k = 0; k < steps; k += 1) {
      const a = (k / steps) * Math.PI * 2
      const n = terrainNormal(x + Math.cos(a) * r, z + Math.sin(a) * r, terrainTuning)
      worst = Math.max(worst, (Math.acos(Math.min(1, n.y)) * 180) / Math.PI)
    }
  }
  return worst
}

function distanceToRoute(x: number, z: number): number {
  const route = roverRoutePlan.map((point) => plan(point))
  let best = Infinity
  for (let i = 1; i < route.length; i += 1) {
    const a = route[i - 1]
    const b = route[i]
    const dx = b.x - a.x
    const dz = b.z - a.z
    const t = Math.min(1, Math.max(0, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)))
    best = Math.min(best, Math.hypot(x - (a.x + dx * t), z - (a.z + dz * t)))
  }
  return best
}

function circleCovers(zone: RockKeepOut, x: number, z: number, radius: number): boolean {
  return zone.kind === 'circle' && Math.hypot(zone.x - x, zone.z - z) + radius <= zone.radius
}

describe('mission sites', () => {
  it('are all inside the map', () => {
    const { minX, maxX, minZ, maxZ } = mapLayout.bounds
    for (const site of allSites) {
      expect(site.x, site.id).toBeGreaterThan(minX)
      expect(site.x, site.id).toBeLessThan(maxX)
      expect(site.z, site.id).toBeGreaterThan(minZ)
      expect(site.z, site.id).toBeLessThan(maxZ)
    }
  })

  it('give flat ground across every landing radius', () => {
    for (const landing of landingSites) {
      const site = sites[landing.id]
      // The craft's hard-landing tilt is 9°; these stay well under it. A wall or a rim crest fails here.
      expect(maxSlopeDeg(site.x, site.z, Math.max(4, landing.radius)), landing.id).toBeLessThan(8)
    }
    // The first landings, on the flats, are gentler still.
    for (const id of ['first-hop', 'spherules', 'float-rock'] as const) {
      expect(maxSlopeDeg(sites[id].x, sites[id].z, 6), id).toBeLessThan(5)
    }
  })

  it('lists every landing site once, inside the map', () => {
    const ids = landingSites.map((landing) => landing.id)
    expect(new Set(ids).size).toBe(ids.length)
    const { minX, maxX, minZ, maxZ } = mapLayout.bounds
    for (const id of ids) {
      expect(sites[id].x, id).toBeGreaterThan(minX)
      expect(sites[id].x, id).toBeLessThan(maxX)
      expect(sites[id].z, id).toBeGreaterThan(minZ)
      expect(sites[id].z, id).toBeLessThan(maxZ)
    }
  })

  it('puts the skylights, the cave-in and the vent at their floors, and the alcove 3 m up', () => {
    for (const id of ['first-light', 'middle-eye', 'dim-eye', 'the-choke'] as const) {
      expect(terrainHeight(sites[id].x, sites[id].z, terrainTuning), id).toBeCloseTo(mapLayout.tube.floor, 0)
    }
    const volcano = mapLayout.volcano
    expect(terrainHeight(sites['summit-vent'].x, sites['summit-vent'].z, terrainTuning)).toBeCloseTo(
      volcano.top - volcano.craterDepth - volcano.ventDepth,
      0,
    )
    expect(terrainHeight(sites['summit-rim'].x, sites['summit-rim'].z, terrainTuning)).toBeCloseTo(volcano.top, 0)
    // The alcove's shelf against the Narrows floor beside it, 20 m south across the gorge.
    const alcove = sites.alcove
    const floor = terrainHeight(alcove.x + 10, alcove.z + 17, terrainTuning)
    expect(terrainHeight(alcove.x, alcove.z, terrainTuning) - floor).toBeGreaterThan(2.5)
    expect(terrainHeight(alcove.x, alcove.z, terrainTuning) - floor).toBeLessThan(3.5)
    // With a wall behind it.
    expect(terrainHeight(alcove.x - 5, alcove.z - 9, terrainTuning) - floor).toBeGreaterThan(30)
  })

  it('keep the scatter off every landing radius', () => {
    for (const landing of landingSites) {
      const site = sites[landing.id]
      expect(siteKeepOuts.some((zone) => circleCovers(zone, site.x, site.z, landing.radius))).toBe(true)
      expect(rockKeepOuts.some((zone) => circleCovers(zone, site.x, site.z, landing.radius))).toBe(true)
    }
  })

  it('leaves no scattered rock inside a landing radius or on a ventifact', () => {
    for (const landing of landingSites) {
      const site = sites[landing.id]
      const reach = landing.radius + 6
      const bounds = { minX: site.x - reach, maxX: site.x + reach, minZ: site.z - reach, maxZ: site.z + reach }
      for (const rock of scatterRocks(terrainTuning, rockAssets, bounds, rockKeepOuts)) {
        const radius = rockAssets[rock.asset].radius * rock.scale
        expect(Math.hypot(rock.x - site.x, rock.z - site.z) - radius, landing.id).toBeGreaterThanOrEqual(landing.radius)
      }
    }
    const v = sites.ventifacts
    const bounds = { minX: v.x - 10, maxX: v.x + 10, minZ: v.z - 10, maxZ: v.z + 10 }
    const scattered = scatterRocks(terrainTuning, rockAssets, bounds, rockKeepOuts)
    for (const fixed of ventifactRocks) {
      for (const rock of scattered) {
        const gap = Math.hypot(rock.x - fixed.x, rock.z - fixed.z)
        expect(gap).toBeGreaterThan(siteRockRadius(fixed) + rockAssets[rock.asset].radius * rock.scale)
      }
    }
  })

  it('keeps solid features and grains well off the rover route', () => {
    for (const rock of siteRocks) {
      expect(distanceToRoute(rock.x, rock.z)).toBeGreaterThan(siteRockRadius(rock) + 6)
    }
    for (const id of ['first-hop', 'spherules', 'float-rock'] as const) {
      expect(distanceToRoute(sites[id].x, sites[id].z), id).toBeGreaterThan(10)
    }
  })
})

describe('site features', () => {
  it('clusters 5–7 ventifacts inside the photo radius, laid along the north wind', () => {
    expect(ventifactRocks.length).toBeGreaterThanOrEqual(5)
    expect(ventifactRocks.length).toBeLessThanOrEqual(7)
    for (const rock of ventifactRocks) {
      expect(Math.hypot(rock.x - sites.ventifacts.x, rock.z - sites.ventifacts.z)).toBeLessThan(6)
      // Each asset's long axis is its local z, so a small yaw keeps it north–south.
      expect(Math.abs(rock.yaw)).toBeLessThan(0.3)
    }
  })

  it('repeats ventifacts and spherule stains around the area, smaller than the mission ones', () => {
    // Wind-cut rocks elsewhere too, laid along the same wind, none bigger than the mission cluster's biggest.
    expect(outcropVentifactRocks.length).toBeGreaterThanOrEqual(10)
    const biggest = Math.max(...ventifactRocks.map(siteRockRadius))
    for (const rock of outcropVentifactRocks) {
      expect(Math.abs(rock.yaw)).toBeLessThan(0.3)
      expect(siteRockRadius(rock)).toBeLessThanOrEqual(biggest)
      expect(Math.hypot(rock.x - sites.ventifacts.x, rock.z - sites.ventifacts.z)).toBeGreaterThan(20)
    }
    // Several spherule stains; the mission's is the first and the biggest, the others on flat ground off the route.
    expect(spheruleStains.length).toBeGreaterThanOrEqual(5)
    const [main, ...others] = spheruleStains
    expect(main).toMatchObject({ x: sites.spherules.x, z: sites.spherules.z })
    for (const stain of others) {
      expect(stain.stainRadius).toBeLessThan(main.stainRadius)
      expect(maxSlopeDeg(stain.x, stain.z, stain.stainRadius)).toBeLessThan(3)
      expect(distanceToRoute(stain.x, stain.z)).toBeGreaterThan(stain.stainRadius + 6)
      expect(Math.hypot(stain.x - main.x, stain.z - main.z)).toBeGreaterThan(30)
    }
  })

  it('makes the float rock a lone large boulder with room to land beside it', () => {
    const asset = rockAssets[floatRockInstance.asset]
    expect(asset.role).toBe('boulder')
    expect(siteRockRadius(floatRockInstance)).toBeGreaterThan(1.2)
    // Within the 6 m landing radius there is ground clear of the rock itself.
    expect(siteRockRadius(floatRockInstance) + 2.5).toBeLessThan(6)
  })

  it('puts the spherules at the foot of the hummock to the north', () => {
    const site = sites.spherules
    const here = terrainHeight(site.x, site.z, terrainTuning)
    expect(terrainHeight(site.x, site.z - 22, terrainTuning)).toBeGreaterThan(here + 2.5)
    expect(maxSlopeDeg(site.x, site.z, 4)).toBeLessThan(2)
  })

  it('runs dust-devil tracks through both mission sites, and scatters the rest far out on the plains', () => {
    for (const id of ['tracks-1', 'tracks-2'] as const) {
      expect(trackShade(sites[id].x, sites[id].z), id).toBeGreaterThan(0.3)
    }
    expect(trackShade(0, 0)).toBe(0)
    expect(trackShade(sites['first-hop'].x, sites['first-hop'].z)).toBe(0)
    // Only the two the mission needs near Percy's first drive; the others 400 m or more away, on flat ground.
    expect(dustDevilTracks).toHaveLength(2 + plainTracks.length)
    expect(plainTracks.length).toBeGreaterThanOrEqual(5)
    expect(plainTracks).toEqual(plainTrackAnchors.map((_, i) => plainTracks[i]))
    for (const track of plainTracks) {
      for (const [x, z] of track.points) {
        for (const id of ['tracks-1', 'tracks-2'] as const) {
          expect(Math.hypot(x - sites[id].x, z - sites[id].z)).toBeGreaterThan(400)
        }
        expect(maxSlopeDeg(x, z, 2)).toBeLessThan(6)
      }
    }
  })

  it('puts the two mission dust-devil tracks at least 50 m apart', () => {
    const first = sites['tracks-1']
    const second = sites['tracks-2']
    expect(Math.hypot(first.x - second.x, first.z - second.z)).toBeGreaterThanOrEqual(50)
    // Separate streaks: the ground between the photo sites is not one continuous track.
    for (let t = 0.2; t <= 0.8; t += 0.1) {
      const x = first.x + (second.x - first.x) * t
      const z = first.z + (second.z - first.z) * t
      expect(trackShade(x, z), `gap at t=${t.toFixed(1)}`).toBe(0)
    }
  })

  it('gives the photographed craters relief that reads from 30–60 m', () => {
    for (const id of ['pedestal-crater', 'chain-1', 'chain-2'] as const) {
      const site = sites[id]
      const floor = terrainHeight(site.x, site.z, terrainTuning)
      let rim = -Infinity
      for (let r = 8; r <= 30; r += 1) {
        for (let k = 0; k < 16; k += 1) {
          const a = (k / 16) * Math.PI * 2
          rim = Math.max(rim, terrainHeight(site.x + Math.cos(a) * r, site.z + Math.sin(a) * r, terrainTuning))
        }
      }
      expect(rim - floor, id).toBeGreaterThan(3)
      expect(rim - floor, id).toBeLessThan(12)
      // docs/map.md: everything on the flats stays within 0–8 m. Chain 2 is out on the crater's ejecta.
      if (id !== 'chain-2') expect(rim, id).toBeLessThan(8)
    }
  })

  it('bakes visible, bounded mineral patches into the ground mesh', () => {
    for (const stain of siteStains) {
      const { x, z } = sites[stain.site]
      const values = []
      for (let dx = -2; dx <= 2; dx += 1) {
        for (let dz = -2; dz <= 2; dz += 1) {
          values.push(mineralShade(stain, x + dx, z + dz))
        }
      }
      expect(Math.max(...values), stain.site).toBeGreaterThan(0.3)
      expect(mineralShade(stain, x + stain.radius + 1, z)).toBe(0)
      if (stain.pattern) expect(Math.min(...values), stain.site).toBeLessThan(0.35)
    }
  })

  it('gives narrow search targets a drawn look', () => {
    const drawn = new Set([...siteScatters.map((item) => item.site), ...siteStains.map((item) => item.site), ...deposits.flatMap((item) => item.site ?? [])])
    for (const id of [
      'basalt-sand',
      'knoll-top',
      'hematite-nodules',
      'bench-lower',
      'bench-upper',
      'carbonate-sample',
      'vein-1',
      'ripples-1',
      'gypsum-veins',
      'olivine-sand',
      'meet-percy',
      'tone-1',
      'tone-3',
      'polygons',
      'ejecta-1',
      'aa-1',
      'aa-2',
      'aa-3',
    ] as const) {
      expect(drawn.has(id), id).toBe(true)
    }
    expect(sites['first-hop'].kind).toBe('hill')
    expect(Math.hypot(sites['tracks-1'].x - sites['tracks-2'].x, sites['tracks-1'].z - sites['tracks-2'].z)).toBeGreaterThanOrEqual(50)
  })

  it('runs the boulder track down a hillside, dark along its middle, to the boulder at the bottom', () => {
    const heights = boulderTrack.points.map(([x, z]) => terrainHeight(x, z, terrainTuning))
    for (let i = 1; i < heights.length; i += 1) expect(heights[i], `point ${i}`).toBeLessThan(heights[i - 1])
    expect(heights[0] - heights[heights.length - 1]).toBeGreaterThan(12)
    for (const [x, z] of boulderTrack.points) expect(furrowShade(x, z)).toBeGreaterThan(0.8)
    expect(furrowShade(sites['boulder-track-1'].x + 6, sites['boulder-track-1'].z)).toBe(0)
    const [endX, endZ] = boulderTrack.points[boulderTrack.points.length - 1]
    expect(Math.hypot(trackBoulder.x - endX, trackBoulder.z - endZ)).toBeLessThan(3)
  })

  it('feeds the solid site rocks to the collision world by tile', () => {
    const rock = floatRockInstance
    const inside = withFixedRocks([], siteRocks, { minX: rock.x - 1, maxX: rock.x + 1, minZ: rock.z - 1, maxZ: rock.z + 1 })
    expect(inside).toEqual([rock])
    const edge = withFixedRocks([], siteRocks, { minX: rock.x - 2, maxX: rock.x, minZ: rock.z - 1, maxZ: rock.z + 1 })
    expect(edge).toEqual([])
  })
})
