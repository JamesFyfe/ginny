import { describe, expect, it } from 'vitest'
import { flightTuning, terrainTuning } from '../config/tuning.ts'
import {
  sampleSurface,
  terrainBounds,
  terrainHeight,
  terrainNormal,
  terrainRockiness,
} from './terrain.ts'

describe('terrain height', () => {
  it('is flat on the landing pad', () => {
    expect(terrainHeight(0, 0, terrainTuning)).toBe(0)
    expect(terrainHeight(4, -3, terrainTuning)).toBe(0)
    const radius = terrainTuning.padRadius
    for (let x = -radius; x <= radius; x += 2) {
      for (let z = -radius; z <= radius; z += 2) {
        if (Math.hypot(x, z) <= radius) expect(terrainHeight(x, z, terrainTuning)).toBe(0)
      }
    }
  })

  it('raises rocky hills above a low plain', () => {
    const { minX, maxX, minZ, maxZ } = terrainBounds(terrainTuning)
    let peak = 0
    for (let x = minX; x <= maxX; x += 5) {
      for (let z = minZ; z <= maxZ; z += 5) {
        peak = Math.max(peak, terrainHeight(x, z, terrainTuning))
      }
    }
    expect(peak).toBeGreaterThan(4)
    expect(peak).toBeLessThan(9)
    const hills = terrainTuning.hills
    expect(hills.length).toBeGreaterThan(1)
    let nearPad = 0
    for (let x = -45; x <= 45; x += 3) {
      for (let z = -45; z <= 45; z += 3) {
        if (Math.hypot(x, z) <= terrainTuning.padRadius) continue
        nearPad = Math.max(nearPad, terrainHeight(x, z, terrainTuning))
      }
    }
    expect(nearPad).toBeLessThan(2.2)
  })

  it('leans off the pad', () => {
    const { minX, maxX, minZ, maxZ } = terrainBounds(terrainTuning)
    let horizontal = 0
    for (let x = minX; x <= maxX && horizontal <= 0.015; x += 5) {
      for (let z = minZ; z <= maxZ && horizontal <= 0.015; z += 5) {
        if (Math.hypot(x, z) <= terrainTuning.padRadius) continue
        const normal = terrainNormal(x, z, terrainTuning)
        horizontal = Math.max(horizontal, Math.hypot(normal.x, normal.z))
      }
    }
    expect(horizontal).toBeGreaterThan(0.015)
  })

  it('keeps the plain landable and the hills steeper', () => {
    // This sweep reaches past the patch, so it leaves out the map's craters and knolls.
    const patch = { ...terrainTuning, map: undefined }
    let plainTilt = 0
    let hillTilt = 0
    const margin = (3 * Math.PI) / 180
    for (let x = -240; x <= 240; x += 4) {
      for (let z = -240; z <= 240; z += 4) {
        const normal = terrainNormal(x, z, patch)
        const tilt = Math.acos(Math.min(1, normal.y))
        const onHill = terrainTuning.hills.some(
          (hill) => Math.hypot(x - hill.x, z - hill.z) < hill.radius * (hill.stretch ?? 1) + 10,
        )
        if (onHill) hillTilt = Math.max(hillTilt, tilt)
        else plainTilt = Math.max(plainTilt, tilt)
      }
    }
    expect(plainTilt).toBeLessThan(flightTuning.hardLandingTilt - margin)
    expect(hillTilt).toBeGreaterThan((12 * Math.PI) / 180)
    expect(hillTilt).toBeLessThan((40 * Math.PI) / 180)
  })
})

describe('terrain surface', () => {
  it('is bare sand on the pad and has both rock and open ground nearby', () => {
    expect(terrainRockiness(0, 0, terrainTuning)).toBe(0)
    const { minX, maxX, minZ, maxZ } = terrainBounds(terrainTuning)
    let rocky = 0
    let openSand = 1
    for (let x = minX; x <= maxX; x += 2) {
      for (let z = minZ; z <= maxZ; z += 2) {
        const distance = Math.hypot(x, z)
        const rockiness = terrainRockiness(x, z, terrainTuning)
        rocky = Math.max(rocky, rockiness)
        if (distance > terrainTuning.padRadius) openSand = Math.min(openSand, rockiness)
      }
    }
    expect(rocky).toBeGreaterThan(0.8)
    expect(openSand).toBeLessThan(0.05)
  })

  it('matches the height sample and repeats itself', () => {
    const sample = sampleSurface(40, -25, terrainTuning)
    expect(sample.height).toBe(terrainHeight(40, -25, terrainTuning))
    const x = 180
    const z = -160
    expect(terrainHeight(x, z, terrainTuning)).toBe(terrainHeight(x, z, terrainTuning))
    expect(terrainRockiness(x, z, terrainTuning)).toBe(terrainRockiness(x, z, terrainTuning))
    expect(sampleSurface(x, z, terrainTuning)).toEqual(sampleSurface(x, z, terrainTuning))
  })
})
