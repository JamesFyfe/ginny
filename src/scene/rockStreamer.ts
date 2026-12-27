import { rockArea, rockAssets, rockStream, rockWorkers } from '../config/rocks.ts'
import { rockKeepOuts } from '../config/keepOuts.ts'
import { terrainTuning } from '../config/tuning.ts'
import {
  rockChunkDistance,
  rockChunkKey,
  rockChunksAround,
  rockField,
  scatterRockChunk,
  storeRockChunk,
  unpackRocks,
  type RockChunk,
  type RockField,
  type RockTier,
} from '../game/rockChunks.ts'
import type { RockBounds } from '../game/rocks.ts'
import { failLoading, useLoading } from '../state/loading.ts'
import { buildVariants, keepRoles, type RockVariantData } from './rockInstances.ts'
import type { RockChunkReply, RockChunkRequest } from './rockWorker.ts'

/** A chunk ready to draw: one entry per rock asset. */
export type LoadedRockChunk = {
  ix: number
  iz: number
  tier: RockTier
  variants: RockVariantData[]
}

type Slot = {
  ix: number
  iz: number
  distance: number
  /** Tier the camera asks for. */
  wanted: RockTier
  /** Tier a worker is scattering, or -1. */
  pending: RockTier
  loaded: LoadedRockChunk | null
}

type Point = { x: number; z: number }

const tiers = rockStream.tiers
const lastTier = tiers.length - 1
/** Main-thread budget per frame when there are no workers, milliseconds. */
const syncBudget = 8

/**
 * Tier for a chunk at this distance, or -1 past every keep distance. A loaded
 * tier is held until the chunk is past its keep distance, so edges do not churn.
 */
export function pickRockTier(distance: number, current = -1): RockTier {
  let tier = -1
  for (let index = 0; index < tiers.length; index += 1) {
    if (distance <= tiers[index].reach) {
      tier = index
      break
    }
  }
  if (current >= 0 && (tier < 0 || tier > current) && distance <= tiers[current].keep) return current
  if (tier < 0 && current >= 0) {
    // Past the last reach: step down through the keeps instead of dropping at once.
    for (let index = current; index <= lastTier; index += 1) if (distance <= tiers[index].keep) return index
  }
  return tier
}

/**
 * Keeps rock chunks loaded around the camera, each at the tier its distance
 * needs. Chunks are scattered in workers, nearest first, and land in the shared
 * chunk cache the physics reads.
 */
export class RockStreamer {
  readonly field: RockField
  private readonly slots = new Map<string, Slot>()
  private readonly workers: { worker: Worker; jobs: number }[] = []
  /** Workers kept once the game is open. The rest only help behind the loading screen. */
  private readonly keepWorkers: number = 0
  private changed = false
  private needsDispatch = false
  private picked = false
  private disposed = false

  /** `area` is for tests without workers; the workers always scatter the whole rock area. */
  constructor(area: RockBounds = rockArea) {
    this.field = rockField(terrainTuning, rockAssets, rockKeepOuts, area)
    if (typeof Worker === 'undefined') return
    const cores = navigator.hardwareConcurrency ?? 2
    this.keepWorkers = Math.max(1, Math.min(rockWorkers.playing, cores - 2))
    const count = useLoading.getState().open
      ? this.keepWorkers
      : Math.max(this.keepWorkers, Math.min(rockWorkers.loading, cores - rockWorkers.spareCores))
    for (let index = 0; index < count; index += 1) {
      const worker = new Worker(new URL('./rockWorker.ts', import.meta.url), { type: 'module' })
      const entry = { worker, jobs: 0 }
      worker.onmessage = (event: MessageEvent<RockChunkReply>) => {
        entry.jobs -= 1
        const { ix, iz, tier, rocks, variants } = event.data
        this.receive({ ix, iz, tier, rocks: unpackRocks(rocks) }, variants)
        this.dispatch()
      }
      worker.onerror = failLoading
      this.workers.push(entry)
    }
  }

  /** Re-picks chunks and tiers around the camera. Cheap enough to call every few metres. */
  repick(camera: Point): void {
    if (this.disposed) return
    this.needsDispatch = true
    this.picked = true
    for (const { ix, iz } of rockChunksAround(this.field, camera.x, camera.z, tiers[lastTier].reach)) {
      const key = rockChunkKey(ix, iz)
      if (!this.slots.has(key)) this.slots.set(key, { ix, iz, distance: 0, wanted: lastTier, pending: -1, loaded: null })
    }
    for (const [key, slot] of this.slots) {
      slot.distance = rockChunkDistance(slot.ix, slot.iz, camera.x, camera.z)
      const tier = pickRockTier(slot.distance, slot.loaded?.tier ?? -1)
      if (tier < 0) {
        if (slot.loaded) this.changed = true
        this.slots.delete(key)
        continue
      }
      slot.wanted = tier
      if (slot.loaded && slot.loaded.tier < tier) this.downgrade(slot)
    }
  }

  /** Sends work to idle workers, or scatters inline without them. True when the loaded set changed since the last call. */
  update(): boolean {
    if (this.workers.length > this.keepWorkers && useLoading.getState().open) this.retire()
    if (this.needsDispatch) {
      this.needsDispatch = false
      if (this.workers.length > 0) this.dispatch()
      else this.buildInline()
    }
    const changed = this.changed
    this.changed = false
    return changed
  }

  loaded(): LoadedRockChunk[] {
    const out: LoadedRockChunk[] = []
    for (const slot of this.slots.values()) if (slot.loaded) out.push(slot.loaded)
    return out
  }

  /** Share of the chunks in range that are loaded, 0..1. 0 before the first pick. */
  progress(): number {
    if (!this.picked) return 0
    let loaded = 0
    for (const slot of this.slots.values()) if (this.satisfied(slot)) loaded += 1
    return this.slots.size > 0 ? loaded / this.slots.size : 1
  }

  /** Loaded chunks per tier, and how many are being scattered. For the HUD and tests. */
  stats(): { tiers: number[]; pending: number } {
    const counts = tiers.map(() => 0)
    let pending = 0
    for (const slot of this.slots.values()) {
      if (slot.loaded) counts[slot.loaded.tier] += 1
      if (slot.pending >= 0) pending += 1
    }
    return { tiers: counts, pending }
  }

  dispose(): void {
    this.disposed = true
    for (const { worker } of this.workers) worker.terminate()
    this.slots.clear()
  }

  private satisfied(slot: Slot): boolean {
    return slot.loaded !== null && slot.loaded.tier <= slot.wanted
  }

  private queue(): Slot[] {
    const out: Slot[] = []
    for (const slot of this.slots.values()) {
      if (slot.pending >= 0 || this.satisfied(slot)) continue
      out.push(slot)
    }
    out.sort((a, b) => a.distance - b.distance)
    return out
  }

  private dispatch() {
    if (this.disposed) return
    // Behind the loading screen everything is wanted, and the main thread is too busy building the
    // scene to keep handing out work, so the workers get all of it at once. Afterwards a job waits
    // here until a worker is free, as the camera may no longer want it by then.
    const depth = useLoading.getState().open ? 1 : Number.POSITIVE_INFINITY
    if (!this.workers.some((entry) => entry.jobs < depth)) return
    for (const slot of this.queue()) {
      const entry = this.workers.reduce((least, next) => (next.jobs < least.jobs ? next : least))
      if (entry.jobs >= depth) return
      slot.pending = slot.wanted
      entry.jobs += 1
      const request: RockChunkRequest = { ix: slot.ix, iz: slot.iz, tier: slot.wanted }
      entry.worker.postMessage(request)
    }
  }

  /** Lets go of the extra workers the loading screen had, each once it has nothing left to do. */
  private retire() {
    for (let index = this.workers.length - 1; index >= this.keepWorkers; index -= 1) {
      if (this.workers[index].jobs > 0) continue
      this.workers[index].worker.terminate()
      this.workers.splice(index, 1)
    }
  }

  private buildInline() {
    const start = performance.now()
    for (const slot of this.queue()) {
      const chunk = scatterRockChunk(this.field, slot.ix, slot.iz, slot.wanted, tiers[slot.wanted].roles)
      this.receive(chunk, buildVariants(chunk.rocks))
      if (performance.now() - start > syncBudget) {
        this.needsDispatch = true
        break
      }
    }
  }

  private receive(chunk: RockChunk, variants: RockVariantData[]) {
    if (this.disposed) return
    storeRockChunk(this.field, chunk)
    // Stale replies still fill the cache. They are drawn only if the chunk is still wanted.
    const slot = this.slots.get(rockChunkKey(chunk.ix, chunk.iz))
    if (!slot) return
    if (slot.pending === chunk.tier) slot.pending = -1
    if (this.satisfied(slot)) return
    // A less complete chunk than wanted still beats an empty one, but not a loaded one.
    if (chunk.tier > slot.wanted && slot.loaded && slot.loaded.tier <= chunk.tier) return
    this.load(slot, chunk.tier, variants)
  }

  /** Draws the chunk, keeping only the roles the wanted tier draws when it holds more. */
  private load(slot: Slot, tier: RockTier, variants: RockVariantData[]) {
    const held = tier < slot.wanted ? keepRoles(variants, tiers[slot.wanted].roles) : variants
    slot.loaded = { ix: slot.ix, iz: slot.iz, tier: Math.max(tier, slot.wanted), variants: held }
    this.changed = true
  }

  /** A chunk left behind keeps only the roles its new tier draws. */
  private downgrade(slot: Slot) {
    const loaded = slot.loaded
    if (loaded && loaded.tier < slot.wanted) this.load(slot, loaded.tier, loaded.variants)
  }
}

let shared: RockStreamer | null = null
let letGo: ReturnType<typeof setTimeout> | undefined

/** Starts on the rocks round a point before there is a scene to draw them in. Rocks.tsx takes it from there. */
export function startRocks(around: Point): void {
  // Without workers it would hold up the page instead.
  if (typeof Worker === 'undefined') return
  shared ??= new RockStreamer()
  shared.repick(around)
  shared.update()
}

/** The streamer already at work, or a new one. Give it back with releaseRocks. */
export function takeRocks(): RockStreamer {
  clearTimeout(letGo)
  shared ??= new RockStreamer()
  return shared
}

/** Stops the streamer, unless it is taken again at once, as React does in development. */
export function releaseRocks(): void {
  clearTimeout(letGo)
  letGo = setTimeout(() => {
    shared?.dispose()
    shared = null
  })
}
