import { describe, expect, it } from 'vitest'
import { mapLayout, plan, roverRoutePlan } from '../config/map.ts'
import { playArea, sandMargin } from '../config/playArea.ts'
import { terrainTuning } from '../config/tuning.ts'
import { mapBroadHeight } from './map.ts'
import { createTerrain, isSandChunk, isSandTile, terrainDetail, terrainHeight } from './terrain.ts'
import { sampleTile, sandTileSpacing, tileSize, tileSurfaceHeight } from './heightTiles.ts'
import { chunkLods, chunkSize, sandLod } from './terrainChunks.ts'
import { outsideWorld, playCoverage, playDistance, playDistanceExact, worldEdgeDistance } from './playArea.ts'

describe('play area', () => {
  it('covers the whole rover route and the pad with full terrain', () => {
    for (const point of roverRoutePlan) {
      const { x, z } = plan(point)
      expect(terrainDetail(x, z, terrainTuning), `${point}`).toBe(1)
    }
    expect(terrainDetail(0, 0, terrainTuning)).toBe(1)
  })

  it('reaches past the old map square at the start and the end', () => {
    // South of the pad, past the old south edge.
    expect(terrainDetail(0, mapLayout.bounds.maxZ + 150, terrainTuning)).toBe(1)
    // East of the volcano, past the map's east edge.
    const volcano = plan(mapLayout.volcano.at)
    expect(terrainDetail(mapLayout.bounds.maxX + 100, volcano.z, terrainTuning)).toBe(1)
  })

  it('is plain sand far from where Ginny flies, and the sand is the broad level only', () => {
    const far = [
      [-2400, -2800],
      [3300, 600],
      [-2800, 1200],
    ] as const
    for (const [x, z] of far) {
      expect(terrainDetail(x, z, terrainTuning)).toBe(0)
      expect(terrainHeight(x, z, terrainTuning)).toBeCloseTo(
        mapBroadHeight(x, z, mapLayout, playArea.sandSoften),
        6,
      )
    }
  })

  it('reads the grid close to the exact distance', () => {
    let worst = 0
    for (let x = -2900; x < 4100; x += 97) {
      for (let z = -3300; z < 1500; z += 89) {
        worst = Math.max(worst, Math.abs(playDistance(x, z, playArea) - playDistanceExact(x, z, playArea)))
      }
    }
    expect(worst).toBeLessThan(playArea.gridSpacing)
  })

  it('calls a rectangle sand only when no point in it gets full terrain', () => {
    const b = playArea.bounds
    for (let x = b.minX; x < b.maxX; x += 128) {
      for (let z = b.minZ; z < b.maxZ; z += 128) {
        const rect = { minX: x, maxX: x + 128, minZ: z, maxZ: z + 128 }
        const coverage = playCoverage(rect, playArea)
        if (coverage === 'edge') continue
        for (const [px, pz] of [[x, z], [x + 128, z], [x, z + 128], [x + 128, z + 128], [x + 64, z + 64]]) {
          const detail = terrainDetail(px, pz, terrainTuning)
          expect(detail, `${coverage} at ${px}, ${pz}`).toBe(coverage === 'sand' ? 0 : 1)
        }
      }
    }
  })

  it('collides with sand coarsely, on the same grid as the coarsest mesh', () => {
    expect(chunkSize / chunkLods[sandLod].cells).toBe(sandTileSpacing)
    const terrain = createTerrain(terrainTuning)
    const tx = Math.floor(-2400 / tileSize)
    const tz = Math.floor(-2800 / tileSize)
    expect(isSandTile(terrainTuning, tx, tz)).toBe(true)
    const tile = sampleTile(terrain, tx, tz)
    expect(tile.points).toBe(tileSize / sandTileSpacing + 1)
    const x = tile.originX + 16
    const z = tile.originZ + 32
    expect(tileSurfaceHeight(tile, x, z)).toBeCloseTo(terrain.height(x, z), 4)
    // The pad is never sand.
    expect(isSandChunk(terrainTuning, 0, 0)).toBe(false)
    expect(sampleTile(terrain, 0, 0).points).toBe(65)
  })

  it('knows the edge of the world, a sand margin past the map square', () => {
    expect(playArea.bounds.maxX).toBe(mapLayout.bounds.maxX + sandMargin)
    expect(outsideWorld(0, 0, playArea)).toBe(false)
    expect(outsideWorld(playArea.bounds.maxX + 1, 0, playArea)).toBe(true)
    expect(worldEdgeDistance(0, playArea.bounds.maxZ - 40, playArea)).toBeCloseTo(40)
  })
})
