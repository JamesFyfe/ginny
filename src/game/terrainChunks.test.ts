import RAPIER from '@dimforge/rapier3d-compat'
import { describe, expect, it } from 'vitest'
import { mapLayout } from '../config/map.ts'
import { terrainTuning } from '../config/tuning.ts'
import { heightTile, sampleTile, tileSize, tileSurfaceHeight } from './heightTiles.ts'
import { initRapier } from './physics.ts'
import { createTerrain, surfaceHeight, terrainHeight } from './terrain.ts'
import { buildChunk, chunkDistance, chunkGrid, chunkLods, chunkSize, lodsFor, pickLod } from './terrainChunks.ts'

const terrain = createTerrain(terrainTuning)

function triangleNormal(p: Float32Array, a: number, b: number, c: number) {
  const ax = p[b * 3] - p[a * 3]
  const ay = p[b * 3 + 1] - p[a * 3 + 1]
  const az = p[b * 3 + 2] - p[a * 3 + 2]
  const bx = p[c * 3] - p[a * 3]
  const by = p[c * 3 + 1] - p[a * 3 + 1]
  const bz = p[c * 3 + 2] - p[a * 3 + 2]
  return { x: ay * bz - az * by, y: az * bx - ax * bz, z: ax * by - ay * bx }
}

describe('terrain chunks', () => {
  it('covers the whole map', () => {
    const chunks = chunkGrid(mapLayout.bounds)
    const { minX, maxX, minZ, maxZ } = mapLayout.bounds
    expect(Math.min(...chunks.map((c) => c.minX))).toBeLessThanOrEqual(minX)
    expect(Math.max(...chunks.map((c) => c.minX + chunkSize))).toBeGreaterThanOrEqual(maxX)
    expect(Math.min(...chunks.map((c) => c.minZ))).toBeLessThanOrEqual(minZ)
    expect(Math.max(...chunks.map((c) => c.minZ + chunkSize))).toBeGreaterThanOrEqual(maxZ)
  })

  it('gets coarser with distance and holds its level near a boundary', () => {
    expect(pickLod(0)).toBe(0)
    expect(pickLod(chunkLods[0].until + 1)).toBe(1)
    expect(pickLod(chunkLods[0].until + 1, 0)).toBe(0)
    expect(pickLod(chunkLods[0].until * 1.5, 0)).toBe(1)
    expect(pickLod(chunkLods[0].until - 1, 1)).toBe(1)
    expect(pickLod(1e6)).toBe(chunkLods.length - 1)
    const chunk = { ix: 0, iz: 0, minX: 0, minZ: 0 }
    expect(chunkDistance(chunk, { x: 10, y: 0, z: 10 })).toBe(0)
    expect(chunkDistance(chunk, { x: 10, y: 2000, z: 10 }, 0, 5)).toBe(1995)
  })

  it('holds finer levels further out on steep ground', () => {
    const at = (x: number, z: number, lod: number) =>
      buildChunk(terrainTuning, Math.floor(x / chunkSize), Math.floor(z / chunkSize), lod)
    const butte = at(-605, -644, 3)
    const flats = at(300, 200, 3)
    expect(butte.error).toBeGreaterThan(4)
    expect(flats.error).toBeLessThan(1)
    // The same whichever level is built, so a chunk never flips between two.
    for (const lod of [0, 1, 2]) expect(at(-605, -644, lod).error).toBeCloseTo(butte.error, 4)
    expect(pickLod(1000, -1, lodsFor(flats.error))).toBe(3)
    expect(pickLod(1000, -1, lodsFor(butte.error))).toBeLessThan(3)
    // The collider's level stays near the craft, and ranges still grow with the level.
    const lods = lodsFor(butte.error)
    expect(lods[0]).toEqual(chunkLods[0])
    for (let i = 1; i < lods.length; i += 1) expect(lods[i].until).toBeGreaterThan(lods[i - 1].until)
    // Plain sand is collided with at its own coarse level.
    expect(lodsFor(0)).toBe(chunkLods)
  })

  it('cuts coarse cells along the contour, facing up', () => {
    const chunk = buildChunk(terrainTuning, Math.floor(-605 / chunkSize), Math.floor(-644 / chunkSize), 3)
    const cells = chunkLods[3].cells
    const y = (v: number) => chunk.positions[v * 3 + 1]
    let across = 0
    for (let cell = 0; cell < cells * cells; cell += 1) {
      const a = Math.floor(cell / cells) * (cells + 1) + (cell % cells)
      const [b, c, d] = [a + 1, a + cells + 1, a + cells + 2]
      const corners = [...chunk.indices.slice(cell * 6, cell * 6 + 6)]
      const shared = corners.filter((v, i) => corners.indexOf(v) !== i).sort((p, q) => p - q)
      const flip = Math.abs(y(a) - y(d)) < Math.abs(y(c) - y(b))
      expect(shared).toEqual(flip ? [a, d] : [b, c])
      if (flip) across += 1
      expect(triangleNormal(chunk.positions, corners[0], corners[1], corners[2]).y).toBeGreaterThan(0)
      expect(triangleNormal(chunk.positions, corners[3], corners[4], corners[5]).y).toBeGreaterThan(0)
    }
    expect(across).toBeGreaterThan(0)
    expect(across).toBeLessThan(cells * cells)
  })

  it('draws the plateau above the lava tube while caching the floor for physics', () => {
    const x = 2785, z = -1074
    const ix = Math.floor(x / chunkSize), iz = Math.floor(z / chunkSize)
    const chunk = buildChunk(terrainTuning, ix, iz, 0)
    const vertex = (x - ix * chunkSize) * (chunkSize + 1) + z - iz * chunkSize
    expect(chunk.positions[vertex * 3 + 1]).toBeCloseTo(surfaceHeight(x, z, terrainTuning), 4)
    expect(chunk.positions[vertex * 3 + 1]).toBeGreaterThan(mapLayout.tube.ceiling)
    for (const tile of chunk.tiles ?? []) {
      expect(tile.heights).toEqual(sampleTile(terrain, tile.tx, tile.tz).heights)
    }
  })

  it('draws level 0 on the same samples and diagonal as the physics tile', () => {
    const chunk = buildChunk(terrainTuning, -5, -7, 0)
    expect(chunk.tiles).toHaveLength(4)
    for (const tile of chunk.tiles ?? []) {
      const direct = sampleTile(terrain, tile.tx, tile.tz)
      expect(Array.from(tile.heights)).toEqual(Array.from(direct.heights))
    }
    // Every grid triangle faces up and spans the (x0, z1)–(x1, z0) diagonal.
    const cells = chunkLods[0].cells
    const grid = cells * cells * 2
    for (let t = 0; t < grid; t += 97) {
      const [a, b, c] = chunk.indices.slice(t * 3, t * 3 + 3)
      expect(triangleNormal(chunk.positions, a, b, c).y).toBeGreaterThan(0)
    }
    const tile = chunk.tiles![0]
    const at = { x: tile.originX + 10.7, z: tile.originZ + 20.6 }
    // Cell (10, 20), upper triangle: corners (x0,z1), (x1,z1), (x1,z0).
    const p = chunk.positions
    const v = (i: number, j: number) => (i * (cells + 1) + j) * 3 + 1
    const h01 = p[v(10, 21)]
    const h11 = p[v(11, 21)]
    const h10 = p[v(11, 20)]
    const drawn = h11 + (h01 - h11) * (1 - 0.7) + (h10 - h11) * (1 - 0.6)
    expect(tileSurfaceHeight(tile, at.x, at.z)).toBeCloseTo(drawn, 5)
  })

  it('resolves broad 60–70 degree faces at the crater lip on the collision grid', () => {
    const { at, radius } = mapLayout.quarry
    const ix = Math.floor((at[0] + radius) / chunkSize)
    const iz = Math.floor(-at[1] / chunkSize)
    const chunk = buildChunk(terrainTuning, ix, iz, 0)
    const cells = chunkSize * 2
    let steep = 0
    for (let i = 0; i < cells * cells * 6; i += 3) {
      const a = chunk.indices[i], b = chunk.indices[i + 1], c = chunk.indices[i + 2]
      const n = triangleNormal(chunk.positions, a, b, c)
      const angle = Math.atan2(Math.hypot(n.x, n.z), n.y) * 180 / Math.PI
      if (angle < 60 || angle > 70) continue
      const x = (chunk.positions[a * 3] + chunk.positions[b * 3] + chunk.positions[c * 3]) / 3
      const z = (chunk.positions[a * 3 + 2] + chunk.positions[b * 3 + 2] + chunk.positions[c * 3 + 2]) / 3
      const y = (chunk.positions[a * 3 + 1] + chunk.positions[b * 3 + 1] + chunk.positions[c * 3 + 1]) / 3
      const tile = heightTile(terrain, Math.floor(x / tileSize), Math.floor(z / tileSize))
      expect(tileSurfaceHeight(tile, x, z)).toBeCloseTo(y, 4)
      steep++
    }
    expect(steep).toBeGreaterThan(500)
  })

  it('matches Rapier on the heightfield tile', async () => {
    await initRapier()
    const tile = heightTile(terrain, -9, -14)
    const world = new RAPIER.World({ x: 0, y: 0, z: 0 })
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed())
    world.createCollider(
      RAPIER.ColliderDesc.heightfield(tile.points - 1, tile.points - 1, tile.heights, {
        x: tileSize,
        y: 1,
        z: tileSize,
      }).setTranslation(tile.originX + tileSize / 2, 0, tile.originZ + tileSize / 2),
      body,
    )
    world.step()
    for (const [u, v] of [
      [3.2, 7.7],
      [30.9, 12.05],
      [50.5, 50.4],
      [12.75, 61.1],
    ]) {
      const x = tile.originX + u
      const z = tile.originZ + v
      const hit = world.castRay(new RAPIER.Ray({ x, y: 500, z }, { x: 0, y: -1, z: 0 }), 1000, true)
      expect(hit).not.toBeNull()
      expect(500 - hit!.timeOfImpact).toBeCloseTo(tileSurfaceHeight(tile, x, z), 3)
    }
    world.free()
  })

  it('hangs outward-facing skirts deep enough to hide a coarser neighbour', () => {
    const chunk = buildChunk(terrainTuning, 2, -3, 3)
    const cells = chunkLods[3].cells
    const gridTriangles = cells * cells * 2
    const total = chunk.indices.length / 3
    expect(total - gridTriangles).toBe(cells * 4 * 2)
    const centre = { x: (2 + 0.5) * chunkSize, z: (-3 + 0.5) * chunkSize }
    for (let t = gridTriangles; t < total; t += 5) {
      const [a, b, c] = chunk.indices.slice(t * 3, t * 3 + 3)
      const n = triangleNormal(chunk.positions, a, b, c)
      const mx = (chunk.positions[a * 3] + chunk.positions[b * 3] + chunk.positions[c * 3]) / 3
      const mz = (chunk.positions[a * 3 + 2] + chunk.positions[b * 3 + 2] + chunk.positions[c * 3 + 2]) / 3
      expect(n.x * (mx - centre.x) + n.z * (mz - centre.z)).toBeGreaterThan(0)
    }
  })

  it('samples the terrain function at its vertices', () => {
    const chunk = buildChunk(terrainTuning, 0, 0, 2)
    for (let v = 0; v < 50; v += 7) {
      const x = chunk.positions[v * 3]
      const z = chunk.positions[v * 3 + 2]
      expect(chunk.positions[v * 3 + 1]).toBeCloseTo(terrainHeight(x, z, terrainTuning), 4)
    }
    for (const value of chunk.colors) expect(Number.isFinite(value)).toBe(true)
  })
})
