import { BufferAttribute, BufferGeometry, Mesh, type Group, type Material } from 'three'
import { playArea } from '../config/playArea.ts'
import { terrainTuning } from '../config/tuning.ts'
import { storeHeightTile } from '../game/heightTiles.ts'
import { createTerrain, isSandChunk } from '../game/terrain.ts'
import {
  buildChunk,
  chunkDistance,
  chunkGrid,
  hasOpening,
  pickLod,
  sandLod,
  type ChunkArrays,
  type ChunkSpec,
} from '../game/terrainChunks.ts'
import type { ChunkRequest } from './terrainWorker.ts'

type Slot = {
  spec: ChunkSpec
  /** Plain sand: only ever built at the coarsest level. */
  sand: boolean
  opening: boolean
  mesh: Mesh | null
  /** Level the mesh was built at, or -1 with no mesh. */
  lod: number
  /** Level the camera asks for, or -1 when the chunk is out of sight. */
  wanted: number
  /** Level a worker is building, or -1. */
  pending: number
  distance: number
  minY: number
  maxY: number
}

type Point = { x: number; y: number; z: number }

/** The camera must move this far, metres, before levels are picked again. */
const repickStep = 4
/** Main-thread budget per frame when there are no workers, milliseconds. */
const syncBudget = 6

/**
 * Keeps one mesh per chunk of the map, at a level of detail picked from its
 * distance to the camera. Chunks are built in workers, nearest first; a chunk
 * keeps drawing its old level until the new one arrives. Chunks past the fog
 * are hidden, and their fine meshes freed.
 */
export class TerrainStreamer {
  private readonly slots = new Map<string, Slot>()
  private readonly workers: { worker: Worker; busy: Slot | null }[] = []
  private readonly sampler = createTerrain(terrainTuning)
  private last: Point | null = null
  private lastHide = -1
  private disposed = false

  private readonly group: Group
  private readonly material: Material

  constructor(group: Group, material: Material) {
    this.group = group
    this.material = material
    for (const spec of chunkGrid(playArea.bounds)) {
      this.slots.set(`${spec.ix},${spec.iz}`, {
        spec,
        opening: hasOpening(terrainTuning, spec.minX, spec.minZ),
        sand: isSandChunk(terrainTuning, spec.ix, spec.iz),
        mesh: null,
        lod: -1,
        wanted: -1,
        pending: -1,
        distance: Number.POSITIVE_INFINITY,
        minY: 0,
        maxY: 0,
      })
    }
    if (typeof Worker === 'undefined') return
    const count = Math.max(1, Math.min(3, (navigator.hardwareConcurrency ?? 2) - 1))
    for (let index = 0; index < count; index += 1) {
      const worker = new Worker(new URL('./terrainWorker.ts', import.meta.url), { type: 'module' })
      const entry = { worker, busy: null as Slot | null }
      worker.onmessage = (event: MessageEvent<ChunkArrays>) => {
        entry.busy = null
        this.receive(event.data)
        this.dispatch()
      }
      this.workers.push(entry)
    }
  }

  /** Call every frame with the camera's world position and the distance past which nothing shows. */
  update(camera: Point, hideBeyond: number): void {
    if (this.disposed) return
    const moved =
      !this.last ||
      Math.hypot(camera.x - this.last.x, camera.y - this.last.y, camera.z - this.last.z) > repickStep ||
      hideBeyond !== this.lastHide
    if (moved) {
      this.last = { ...camera }
      this.lastHide = hideBeyond
      this.repick(camera, hideBeyond)
    }
    if (this.workers.length > 0) this.dispatch()
    else this.buildInline()
  }

  dispose(): void {
    this.disposed = true
    for (const { worker } of this.workers) worker.terminate()
    for (const slot of this.slots.values()) this.drop(slot)
  }

  private repick(camera: Point, hideBeyond: number) {
    for (const slot of this.slots.values()) {
      slot.distance = chunkDistance(slot.spec, camera, slot.minY, slot.maxY)
      if (slot.distance > hideBeyond) {
        slot.wanted = -1
        if (slot.mesh) slot.mesh.visible = false
        // Fine meshes out of sight are only memory. Coarse ones are cheap to keep for the next glance.
        if (slot.lod >= 0 && slot.lod <= 1) this.drop(slot)
        continue
      }
      slot.wanted = slot.sand ? sandLod : pickLod(slot.distance, slot.lod)
      if (slot.opening && slot.distance < 450) slot.wanted = 0
      if (slot.mesh) slot.mesh.visible = true
    }
  }

  /** Chunks whose wanted level differs from what they show, nearest first. */
  private queue(): Slot[] {
    const out: Slot[] = []
    for (const slot of this.slots.values()) {
      if (slot.wanted < 0 || slot.wanted === slot.lod || slot.pending === slot.wanted) continue
      if (slot.pending >= 0) continue
      out.push(slot)
    }
    out.sort((a, b) => a.distance - b.distance)
    return out
  }

  private dispatch() {
    const idle = this.workers.filter((entry) => !entry.busy)
    if (idle.length === 0) return
    const queue = this.queue()
    for (let index = 0; index < idle.length && index < queue.length; index += 1) {
      const slot = queue[index]
      const entry = idle[index]
      slot.pending = slot.wanted
      entry.busy = slot
      const request: ChunkRequest = { ix: slot.spec.ix, iz: slot.spec.iz, lod: slot.wanted }
      entry.worker.postMessage(request)
    }
  }

  private buildInline() {
    const start = performance.now()
    for (const slot of this.queue()) {
      this.receive(buildChunk(terrainTuning, slot.spec.ix, slot.spec.iz, slot.wanted))
      if (performance.now() - start > syncBudget) break
    }
  }

  private receive(chunk: ChunkArrays) {
    if (this.disposed) return
    // Level-0 heights are the physics tiles under this chunk. Keep them so the collider needn't resample.
    for (const tile of chunk.tiles ?? []) storeHeightTile(this.sampler, tile)
    const slot = this.slots.get(`${chunk.ix},${chunk.iz}`)
    if (!slot) return
    if (slot.pending === chunk.lod) slot.pending = -1
    // A stale level still beats an empty hole, but never replaces a mesh the camera wants.
    if (chunk.lod !== slot.wanted && (slot.mesh || slot.wanted < 0)) return
    slot.minY = chunk.minY
    slot.maxY = chunk.maxY
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(chunk.positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(chunk.normals, 3))
    geometry.setAttribute('color', new BufferAttribute(chunk.colors, 3))
    geometry.setAttribute('uv', new BufferAttribute(chunk.uvs, 2))
    geometry.setIndex(new BufferAttribute(chunk.indices, 1))
    geometry.computeBoundingBox()
    geometry.computeBoundingSphere()
    if (slot.mesh) {
      slot.mesh.geometry.dispose()
      slot.mesh.geometry = geometry
    } else {
      const mesh = new Mesh(geometry, this.material)
      mesh.matrixAutoUpdate = false
      mesh.receiveShadow = true
      mesh.name = `terrain ${chunk.ix},${chunk.iz}`
      this.group.add(mesh)
      slot.mesh = mesh
    }
    slot.mesh.visible = slot.wanted >= 0
    slot.lod = chunk.lod
  }

  private drop(slot: Slot) {
    if (!slot.mesh) return
    this.group.remove(slot.mesh)
    slot.mesh.geometry.dispose()
    slot.mesh = null
    slot.lod = -1
  }

  /** Chunks drawn now, per level. For the HUD and tests. */
  stats(): number[] {
    const counts: number[] = []
    for (const slot of this.slots.values()) {
      if (!slot.mesh?.visible) continue
      counts[slot.lod] = (counts[slot.lod] ?? 0) + 1
    }
    return counts
  }
}
