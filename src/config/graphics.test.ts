import { describe, expect, it } from 'vitest'
import { defaultGraphicsQuality, graphicsQualities, qualityPresets, shadowLayers, terrainShadowTuning } from './graphics.ts'
import { skyPalette } from './skyPalette.ts'

describe('graphics presets', () => {
  it('step up in cost from Performance to Quality', () => {
    const [performance, balanced, quality] = graphicsQualities.map((name) => qualityPresets[name])
    expect(performance.maxDpr).toBeLessThanOrEqual(balanced.maxDpr)
    expect(balanced.maxDpr).toBeLessThanOrEqual(quality.maxDpr)
    expect(performance.terrainShadowMapSize).toBe(0)
    expect(quality.terrainShadowMapSize).toBeGreaterThanOrEqual(balanced.terrainShadowMapSize)
    expect(performance.bloom || performance.ao || performance.rockShadows).toBe(false)
    expect(quality.environmentEvery).toBeLessThanOrEqual(performance.environmentEvery)
  })

  it('defaults to one of them', () => {
    expect(graphicsQualities).toContain(defaultGraphicsQuality)
  })

  it('keeps the terrain shadow layers off the default layer', () => {
    expect(shadowLayers.terrain).not.toBe(0)
    expect(shadowLayers.near).not.toBe(0)
    expect(shadowLayers.near).not.toBe(shadowLayers.terrain)
  })

  it('covers the ground out past the daytime haze', () => {
    const day = skyPalette[skyPalette.length - 1]!.sky
    expect(terrainShadowTuning.halfSize).toBeLessThan(day.fogFar)
    expect(terrainShadowTuning.lightDistance * 2).toBeGreaterThan(terrainShadowTuning.halfSize * 2)
  })
})

describe('sky palette', () => {
  it('runs from night to day in rising sun elevation', () => {
    for (let index = 1; index < skyPalette.length; index += 1) {
      expect(skyPalette[index]!.elevation).toBeGreaterThan(skyPalette[index - 1]!.elevation)
    }
    expect(skyPalette[0]!.sky.stars).toBe(1)
    expect(skyPalette[skyPalette.length - 1]!.sky.stars).toBe(0)
  })

  it('starts the haze before it hides everything', () => {
    for (const { sky } of skyPalette) expect(sky.fogNear).toBeLessThan(sky.fogFar)
  })
})
