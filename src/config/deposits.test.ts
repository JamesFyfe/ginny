import { describe, expect, it } from 'vitest'
import { createCampaign } from '../game/campaign.ts'
import { scanDeposits } from '../game/scanner.ts'
import { depositSubject } from '../game/deposits.ts'
import { missions } from '../game/mission.ts'
import { terrainHeight, terrainNormal } from '../game/terrain.ts'
import { depositAt, depositById, deposits, depositsNear, depositsOf, depositSize } from './deposits.ts'
import { materialById, materialIds } from '../game/materials.ts'
import { mapLayout } from './map.ts'
import { siteById } from './sites.ts'
import { terrainTuning } from './tuning.ts'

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

describe('resource deposits', () => {
  it('have unique ids, inside the map', () => {
    expect(new Set(deposits.map((deposit) => deposit.id)).size).toBe(deposits.length)
    const { minX, maxX, minZ, maxZ } = mapLayout.bounds
    for (const deposit of deposits) {
      expect(deposit.x, deposit.id).toBeGreaterThan(minX)
      expect(deposit.x, deposit.id).toBeLessThan(maxX)
      expect(deposit.z, deposit.id).toBeGreaterThan(minZ)
      expect(deposit.z, deposit.id).toBeLessThan(maxZ)
    }
  })

  it('sit on ground level enough to land on across their circle', () => {
    for (const deposit of deposits) expect(maxSlopeDeg(deposit.x, deposit.z, deposit.radius), deposit.id).toBeLessThan(8)
  })

  it('keep clear of mission sample circles, so F means one thing', () => {
    for (const def of missions) {
      for (const shot of def.shots) {
        if (!shot.sample || !shot.site) continue
        const site = siteById(shot.site)!
        for (const deposit of deposits) {
          // The patch the mission points at is a deposit itself, and F there takes the mission's sample.
          if (shot.patch && deposit.site === site.id) {
            expect(deposit, def.id).toMatchObject({ material: shot.patch, tool: shot.sample, radius: shot.radius })
            continue
          }
          expect(Math.hypot(site.x - deposit.x, site.z - deposit.z), `${deposit.id} near ${def.id}`).toBeGreaterThan(
            (shot.radius ?? 0) + deposit.radius,
          )
        }
      }
    }
  })

  it('teaches materials through mission samples except for optional iron and sulfur deposits', () => {
    for (const id of materialIds) {
      if (id === 'sulfur' || id === 'meteoric-iron') {
        expect(depositsOf(id).length).toBeGreaterThan(0)
        continue
      }
      const lesson = missions.find(def => def.sample?.material === id)
      expect(lesson, id).toBeDefined()
      expect(lesson?.shots.some(shot => shot.sample), id).toBe(true)
    }
  })

  it('keeps free deposits independent', () => {
    for (const [i, a] of deposits.entries()) {
      for (const b of deposits.slice(i + 1)) {
        expect(Math.hypot(a.x - b.x, a.z - b.z), `${a.id} near ${b.id}`).toBeGreaterThan(a.radius + b.radius)
      }
    }
  })

  it('gives every material a second source, with carbonate and ice close enough to hop back', () => {
    for (const id of materialIds) {
      // The meteorite's metal: one piece, from its mission.
      if (materialById(id)?.only) continue
      expect(depositsOf(id).length, id).toBeGreaterThanOrEqual(2)
    }
    const carbonate = depositsOf('carbonate')
    const ice = depositsOf('ice')
    expect(carbonate.length).toBeGreaterThanOrEqual(2)
    expect(ice.length).toBeGreaterThanOrEqual(2)
    const hop = (list: typeof carbonate) =>
      Math.min(...list.flatMap((a, i) => list.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z))))
    expect(hop(carbonate), 'carbonate hop').toBeLessThan(250)
    expect(hop(ice), 'ice hop').toBeLessThan(400)
  })

  it.each([
    { material: 'meteoric-iron', tool: 'scoop', landmark: 'float-rock', stops: [1, 2, 3, 10] },
    { material: 'sulfur', tool: 'drill', landmark: 'sinter', stops: [8, 9, 10] },
  ])('puts $material within scanner range of $landmark and along the route', ({ material, tool, landmark, stops }) => {
    const patches = depositsOf(material)
    expect(new Set(patches.map(patch => patch.stop))).toEqual(new Set(stops))
    for (const patch of patches) expect(patch.tool, patch.id).toBe(tool)

    const campaign = { ...createCampaign(), store: { [material]: 1 } }
    const { x, z } = siteById(landmark)!
    const eye = { x, z, y: terrainHeight(x, z, terrainTuning) + 20 }
    expect(scanDeposits(campaign, eye, 100).some(hit => hit.deposit.material === material)).toBe(true)
  })

  it('puts the ice inside the lava tube, on its floor', () => {
    for (const deposit of depositsOf('ice')) {
      expect(terrainHeight(deposit.x, deposit.z, terrainTuning), deposit.id).toBeCloseTo(mapLayout.tube.floor, 0)
    }
  })

  it('answers lookups by id, material, place and circle, with a subject point for sight lines', () => {
    const nodules = depositById('quarry-nodules')!
    expect(depositsOf('hematite').map((deposit) => deposit.id)).toContain('quarry-nodules')
    expect(depositAt(nodules.x + 1, nodules.z)?.id).toBe('quarry-nodules')
    expect(depositAt(nodules.x + nodules.radius + 1, nodules.z)).toBeUndefined()
    const near = depositsNear(nodules.x, nodules.z, 200)
    expect(near[0].id).toBe('quarry-nodules')
    const subject = depositSubject(nodules)
    expect(subject.y).toBeCloseTo(terrainHeight(nodules.x, nodules.z, terrainTuning) + 0.2)
    expect(depositSize(nodules)).toBe(nodules.radius * 2)
  })
})
