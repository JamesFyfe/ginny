import { describe, expect, it } from 'vitest'
import { defaultGraphicsQuality, graphicsQualities, percyShadowTuning, qualityPresets, shadowLayers, terrainShadowTuning } from './graphics.ts'
import { shadowTuning } from './sky.ts'
import { skyPalette } from './skyPalette.ts'

describe('graphics presets', () => {
  it('offers only Performance and Quality', () => {
    expect(graphicsQualities).toEqual(['performance', 'quality'])
    const { performance, quality } = qualityPresets
    expect(performance.maxDpr).toBeLessThan(quality.maxDpr)
    expect(performance.msaa).toBe(4)
    expect(performance.terrainShadowMapSize).toBe(0)
    expect(quality.terrainShadowMapSize).toBeGreaterThan(0)
    expect(performance.bloom || performance.ao).toBe(false)
    // Without a shadow a rock looks afloat, so both cast them.
    expect(performance.rockShadows && quality.rockShadows).toBe(true)
    expect(quality.environmentEvery).toBeLessThanOrEqual(performance.environmentEvery)
  })

  it('defaults to Performance', () => {
    expect(defaultGraphicsQuality).toBe('performance')
  })

  it('keeps the shadow layers of the terrain, Ginny and Percy off the default layer', () => {
    expect(shadowLayers.terrain).not.toBe(0)
    expect(shadowLayers.near).not.toBe(0)
    expect(new Set(Object.values(shadowLayers)).size).toBe(Object.keys(shadowLayers).length)
    expect(shadowLayers.ginny).not.toBe(0)
    expect(shadowLayers.percy).not.toBe(0)
  })

  it("draws Percy's shadow several times finer than the near map", () => {
    for (const { percyShadowMapSize, shadowMapSize } of Object.values(qualityPresets)) {
      const pixel = (2 * percyShadowTuning.halfSize) / percyShadowMapSize
      expect(pixel).toBeLessThan((2 * shadowTuning.extent) / shadowMapSize / 4)
    }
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
