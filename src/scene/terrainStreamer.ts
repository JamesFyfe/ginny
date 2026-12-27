import { BufferAttribute, BufferGeometry, Group, Mesh, type Material } from 'three'
import { shadowLayers } from '../config/graphics.ts'
import { playArea } from '../config/playArea.ts'
import { terrainTuning } from '../config/tuning.ts'
import { storeHeightTile } from '../game/heightTiles.ts'
import { createTerrain, isSandChunk } from '../game/terrain.ts'
import { cutLedges } from '../game/strataMesh.ts'
import { failLoading, useLoading } from '../state/loading.ts'
import {
  buildChunk,
  chunkDistance,
  chunkGrid,
  chunkLods,
  hasOpening,
  lodsFor,
  pickLod,
  sandLod,
  type ChunkArrays,
  type ChunkLod,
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
  /** Levels and their ranges. Steep chunks hold fine levels further out, known once the first mesh arrives. */
  lods: readonly ChunkLod[]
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
  private readonly workers: { worker: Worker; jobs: number }[] = []
  private readonly sampler = createTerrain(terrainTuning)
  private last: Point | null = null
  private lastHide = -1
  private castShadow = false
  private inlinePending = false
  private disposed = false

  private group: Group
  private material: Material | undefined

  /** Without a scene to go in yet, chunks collect in a group of their own until `show`. */
  constructor(group = new Group(), material?: Material) {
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
        lods: chunkLods,
      })
    }
    if (typeof Worker === 'undefined') return
    const count = Math.max(1, Math.min(3, (navigator.hardwareConcurrency ?? 2) - 1))
    for (let index = 0; index < count; index += 1) {
      const worker = new Worker(new URL('./terrainWorker.ts', import.meta.url), { type: 'module' })
      const entry = { worker, jobs: 0 }
      worker.onmessage = (event: MessageEvent<ChunkArrays>) => {
        entry.jobs -= 1
        this.receive(event.data)
        this.dispatch()
      }
      worker.onerror = failLoading
      this.workers.push(entry)
    }
  }

  /** Moves everything built so far, and to come, into this group with this material. */
  show(group: Group, material: Material): void {
    if (group === this.group && material === this.material) return
    const built = [...this.group.children]
    this.group = group
    this.material = material
    for (const mesh of built) (mesh as Mesh).material = material
    if (built.length > 0) group.add(...built)
  }

  /** Call every frame with the camera's world position and the distance past which nothing shows. */
  update(camera: Point, hideBeyond: number, castShadow = false): void {
    if (this.disposed) return
    if (castShadow !== this.castShadow) {
      this.castShadow = castShadow
      for (const child of this.group.children) child.castShadow = castShadow
    }
    const moved =
      !this.last ||
      Math.hypot(camera.x - this.last.x, camera.y - this.last.y, camera.z - this.last.z) > repickStep ||
      Math.abs(hideBeyond - this.lastHide) > repickStep
    if (moved) {
      this.last = { ...camera }
      this.lastHide = hideBeyond
      // Allow both the camera and the fog boundary to move a step between picks.
      this.repick(camera, hideBeyond + 2 * repickStep)
      // Worker completions dispatch the next job until the queue drains.
      if (this.workers.length > 0) this.dispatch()
      else this.inlinePending = true
    }
    if (this.inlinePending) this.buildInline()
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
      slot.wanted = this.pick(slot)
      if (slot.mesh) slot.mesh.visible = true
    }
  }

  private pick(slot: Slot): number {
    if (slot.sand) return sandLod
    if (slot.opening && slot.distance < 450) return 0
    return pickLod(slot.distance, slot.lod, slot.lods)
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
    // Behind the loading screen the workers get everything at once. See RockStreamer.
    const depth = useLoading.getState().open ? 1 : Number.POSITIVE_INFINITY
    if (!this.workers.some((entry) => entry.jobs < depth)) return
    for (const slot of this.queue()) {
      const entry = this.workers.reduce((least, next) => (next.jobs < least.jobs ? next : least))
      if (entry.jobs >= depth) return
      slot.pending = slot.wanted
      entry.jobs += 1
      const request: ChunkRequest = { ix: slot.spec.ix, iz: slot.spec.iz, lod: slot.wanted }
      entry.worker.postMessage(request)
    }
  }

  private buildInline() {
    this.inlinePending = false
    const start = performance.now()
    for (const slot of this.queue()) {
      this.receive(cutLedges(buildChunk(terrainTuning, slot.spec.ix, slot.spec.iz, slot.wanted), terrainTuning))
      if (performance.now() - start > syncBudget) {
        this.inlinePending = true
        break
      }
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
    const first = slot.lods === chunkLods && chunk.error > 0
    if (first) slot.lods = lodsFor(chunk.error)
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(chunk.positions, 3))
    geometry.setAttribute('normal', new BufferAttribute(chunk.normals, 3))
    geometry.setAttribute('color', new BufferAttribute(chunk.colors, 3))
    geometry.setAttribute('track', new BufferAttribute(chunk.tracks, 3))
    geometry.setAttribute('wheels', new BufferAttribute(chunk.wheels, 3))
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
      mesh.layers.set(shadowLayers.terrain)
      mesh.castShadow = this.castShadow
      mesh.name = `terrain ${chunk.ix},${chunk.iz}`
      this.group.add(mesh)
      slot.mesh = mesh
    }
    slot.mesh.visible = slot.wanted >= 0
    slot.lod = chunk.lod
    // The first mesh shows how steep the chunk is, which may call for a finer one.
    if (first && slot.wanted >= 0) {
      slot.wanted = this.pick(slot)
      if (slot.wanted !== slot.lod) this.inlinePending = this.workers.length === 0
    }
  }

  private drop(slot: Slot) {
    if (!slot.mesh) return
    this.group.remove(slot.mesh)
    slot.mesh.geometry.dispose()
    slot.mesh = null
    slot.lod = -1
  }

  /** Share of the chunks in sight that show the level the camera asks for, 0..1. 0 before the first update. */
  progress(): number {
    let wanted = 0
    let shown = 0
    for (const slot of this.slots.values()) {
      if (slot.wanted < 0) continue
      wanted += 1
      if (slot.lod === slot.wanted) shown += 1
    }
    return wanted > 0 ? shown / wanted : 0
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

let shared: TerrainStreamer | null = null
let letGo: ReturnType<typeof setTimeout> | undefined

/** Starts on the ground round a point before there is a scene to draw it in. Terrain.tsx takes it from there. */
export function startTerrain(camera: Point, hideBeyond: number): void {
  // Without workers it would hold up the page instead.
  if (typeof Worker === 'undefined') return
  shared ??= new TerrainStreamer()
  shared.update(camera, hideBeyond)
}

/** The streamer already at work, or a new one, drawing into this group. Give it back with releaseTerrain. */
export function takeTerrain(group: Group, material: Material): TerrainStreamer {
  clearTimeout(letGo)
  shared ??= new TerrainStreamer(group, material)
  shared.show(group, material)
  return shared
}

/** Stops the streamer, unless it is taken again at once, as React does in development. */
export function releaseTerrain(): void {
  clearTimeout(letGo)
  letGo = setTimeout(() => {
    shared?.dispose()
    shared = null
  })
}
