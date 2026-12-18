import { describe, expect, it } from 'vitest'
import { depositSubject } from '../game/deposits.ts'
import { missions } from '../game/mission.ts'
import { terrainHeight, terrainNormal } from '../game/terrain.ts'
import { depositAt, depositById, deposits, depositsNear, depositsOf, depositSize } from './deposits.ts'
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
      expect(deposit.uses, deposit.id).toBeGreaterThanOrEqual(1)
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
          expect(Math.hypot(site.x - deposit.x, site.z - deposit.z), `${deposit.id} near ${def.id}`).toBeGreaterThan(
            (shot.radius ?? 0) + deposit.radius,
          )
        }
      }
    }
  })

  it('puts the ice inside Umbra Tube, on its floor', () => {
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
