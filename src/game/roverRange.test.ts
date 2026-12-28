import { describe, expect, it } from 'vitest'
import { sites } from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { stopPoint } from './briefing.ts'
import { roverRange } from './roverRange.ts'
import { terrainHeight } from './terrain.ts'
import { linkBytesPerSecond } from './transfer.ts'
import { radioConfigFor } from './upgrades.ts'

function landed(point: { x: number; z: number }) {
  return { ...point, y: terrainHeight(point.x, point.z, terrainTuning) + 0.4 }
}

describe('the canyon radio shadow', () => {
  it('blocks the uplink from the floor even within mast range', () => {
    const radio = radioConfigFor(['antenna-mast', 'antenna-power'])
    const rim = stopPoint(7)
    for (const site of [sites.sunbar, sites['shaded-mud'], sites['plunge-pool']]) {
      const path = roverRange(landed(site), rim)
      expect(path.horizontal).toBeLessThan(radio.maxRangeMetres)
      expect(linkBytesPerSecond(path.radio, radio), site.id).toBe(0)
    }
    expect(linkBytesPerSecond(roverRange(landed(rim), rim).radio, radio)).toBeGreaterThan(0)
  })
})
