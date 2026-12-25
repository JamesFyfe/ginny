import { useGLTF } from '@react-three/drei'
import { useFrame } from '@react-three/fiber'
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  DirectionalLight,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  Object3D,
  PerspectiveCamera,
  Vector3,
  type BufferGeometry,
  type Group,
  type Texture,
} from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { float, mix, normalWorld, positionWorld, smoothstep, texture, vec3, vertexColor } from 'three/tsl'
import { qualityPresets, type GraphicsQuality } from '../config/graphics.ts'
import { cameraTuning } from '../config/tuning.ts'
import { modelUrl } from '../config/models.ts'
import { rockAssets, rockLod, rockLodSettings } from '../config/rocks.ts'
import { bucketByDistance } from '../game/rockLod.ts'
import { rockChunkDistance } from '../game/rockChunks.ts'
import type { RockVariantData } from './rockInstances.ts'
import { rockFullGeometry, rockLodGeometries } from './rockLodGeometry.ts'
import { RockVisibility } from './rockVisibility.ts'
import { RockStreamer, type LoadedRockChunk } from './rockStreamer.ts'
import { failLoading, reportLoading, useLoading } from '../state/loading.ts'

const urls = rockAssets.map((asset) => modelUrl(asset.file))
for (const url of urls) useGLTF.preload(url)

/** Full, mid and coarse meshes, matching the three limits in `rockLod`. */
const levelCount = 1 + rockLodSettings.ratios.length
/** Re-pick chunks after this much camera travel, metres. Finer than chunks, coarser than the LOD refresh. */
const repickStep = 8
const eye = new Vector3()

type RocksProps = {
  quality: GraphicsQuality
  /** Tiling sand and pebble detail. Settles on the upper faces. */
  dustMap?: Texture
}

/**
 * Instanced rocks streamed in chunks around the camera, culled by distance and
 * drawn at three detail levels. Must sit under an untransformed parent: the
 * camera is compared in world space.
 */
export function Rocks({ quality, dustMap }: RocksProps) {
  const shadows = qualityPresets[quality].rockShadows
  const gltfs = useGLTF(urls)
  const sources = useMemo(() => gltfs.map((gltf) => findMesh(gltf.scene)), [gltfs])
  const fulls = useMemo(() => sources.map((source) => rockFullGeometry(source)), [sources])
  const [levels, setLevels] = useState<BufferGeometry[][] | null>(null)
  const group = useRef<Group>(null)
  const streamer = useRef<RockStreamer | null>(null)
  const visibility = useMemo(() => new RockVisibility(), [])
  const dirty = useRef(true)
  const lastPick = useRef(new Vector3(NaN, NaN, NaN))

  useEffect(() => {
    let live = true
    const pending = sources.map((source) =>
      rockLodGeometries(source, rockLodSettings.ratios, rockLodSettings.minTriangles),
    )
    void Promise.all(pending).then((next) => {
      if (live) setLevels(next)
    }, failLoading)
    return () => {
      live = false
    }
  }, [sources])

  useEffect(() => {
    const next = new RockStreamer()
    streamer.current = next
    lastPick.current.set(NaN, NaN, NaN)
    return () => {
      next.dispose()
      if (streamer.current === next) streamer.current = null
    }
  }, [])

  const material = useMemo(() => {
    const next = new MeshStandardNodeMaterial()
    next.roughness = 0.96
    next.metalness = 0
    // Vertex colours are applied here, not by the material flag, so the baked
    // iron-oxide red can be pulled back toward the dusty brown of Jezero rock.
    next.vertexColors = false
    const raw = vertexColor()
    const calmed = vec3(mix(raw.r, raw.g, 0.62), raw.g, mix(raw.b, raw.g, 0.4))
    if (dustMap) {
      const grit = texture(dustMap, positionWorld.xz.mul(1 / 3.5))
      const cover = smoothstep(float(0.08), float(0.78), normalWorld.y).mul(0.68).add(0.2)
      next.colorNode = mix(calmed, calmed.mul(grit.rgb), cover)
    } else {
      next.colorNode = calmed
    }
    return next
  }, [dustMap])

  // One batch per asset, one instanced mesh per level. They grow as more rocks come into range.
  const batches = useMemo(
    () => rockAssets.map(() => ({ meshes: [] as (InstancedMesh | null)[] })),
    [],
  )

  // Meshes made before the simplified geometry or a new material arrived pick them up here.
  useEffect(() => {
    batches.forEach((batch, asset) => {
      batch.meshes.forEach((mesh, level) => {
        if (!mesh) return
        mesh.material = material
        mesh.geometry = levels?.[asset][level] ?? fulls[asset]
        mesh.castShadow = shadows
        mesh.receiveShadow = true
      })
    })
    dirty.current = true
  }, [batches, material, levels, fulls, shadows, quality])

  useEffect(() => {
    return () => {
      material.dispose()
    }
  }, [material])

  useEffect(() => {
    const root = group.current
    return () => {
      for (const batch of batches) {
        for (const mesh of batch.meshes) {
          if (!mesh) continue
          root?.remove(mesh)
          mesh.dispose()
        }
        batch.meshes.length = 0
      }
    }
  }, [batches])

  useFrame((state) => {
    const stream = streamer.current
    const root = group.current
    if (!stream || !root) return
    state.camera.getWorldPosition(eye)
    if (!(eye.distanceTo(lastPick.current) < repickStep)) {
      lastPick.current.copy(eye)
      stream.repick(eye)
    }
    const changed = stream.update()
    // The simplified meshes count too: without them every rock in range is drawn in full.
    if (!useLoading.getState().open) reportLoading('rocks', stream.progress() * (levels ? 1 : 0.9))
    const sun = shadows ? state.scene.getObjectByName('sun') : null
    if (!visibility.update(state.camera, sun instanceof DirectionalLight ? sun : null, changed || dirty.current)) return
    dirty.current = false
    const chunks = stream.loaded()
    // Restore distant silhouettes as the onboard camera magnifies them.
    const zoom = state.camera instanceof PerspectiveCamera
      ? Math.tan(cameraTuning.fov * Math.PI / 360) / Math.tan(state.camera.fov * Math.PI / 360)
      : 1
    for (let asset = 0; asset < rockAssets.length; asset += 1) {
      const range = rockLod[rockAssets[asset].role]
      const reach = quality === 'performance' ? Math.min(range.max, range.performanceMax * zoom) : range.max
      // Until the simplified meshes exist, everything in range uses full detail.
      const limits = levels ? [range.full, range.mid, reach] : [reach]
      const geometries = levels?.[asset] ?? [fulls[asset]]
      fillBatch(batches[asset].meshes, root, chunks, asset, limits, geometries, material, shadows, visibility)
    }
  }, 0.5) // After the flight camera moves, before PostEffects renders.

  return <group ref={group} />
}

const scratch = Array.from({ length: levelCount }, () => new Int32Array(1024))
const counts = new Int32Array(levelCount)

/** Gathers every loaded instance of one asset into its level meshes. */
function fillBatch(
  meshes: (InstancedMesh | null)[],
  root: Group,
  chunks: readonly LoadedRockChunk[],
  asset: number,
  limits: readonly number[],
  geometries: readonly BufferGeometry[],
  material: MeshStandardNodeMaterial,
  shadows: boolean,
  visibility: RockVisibility,
) {
  const totals = new Array<number>(levelCount).fill(0)
  const bounds = geometries[0].boundingSphere!
  const radius = bounds.radius + bounds.center.length()
  const reach = limits[limits.length - 1]
  for (const chunk of chunks) {
    const data = chunk.variants[asset]
    if (data.count === 0) continue
    if (rockChunkDistance(chunk.ix, chunk.iz, eye.x, eye.z) > reach) continue
    if (scratch[0].length < data.count) {
      for (let level = 0; level < levelCount; level += 1) scratch[level] = new Int32Array(data.count * 2)
    }
    bucketByDistance(data.grid, eye.x, eye.y, eye.z, limits, scratch, counts)
    for (let level = 0; level < limits.length; level += 1) {
      const { xs, ys, zs } = data.grid
      const ids = scratch[level]
      let count = 0
      for (let i = 0; i < counts[level]; i++) {
        const id = ids[i]
        if (visibility.includes(xs[id], ys[id], zs[id], radius * data.maxScale)) ids[count++] = id
      }
      if (count === 0) continue
      const geometry = geometries[Math.min(level, geometries.length - 1)]
      const mesh = ensureCapacity(meshes, level, totals[level] + count, root, geometry, material, shadows)
      copyInstances(mesh, totals[level], data, scratch[level], count)
      totals[level] += count
    }
  }
  for (let level = 0; level < meshes.length; level += 1) {
    const mesh = meshes[level]
    if (!mesh) continue
    finishLevel(mesh, totals[level])
  }
}

/** The level's mesh, replaced by a larger one when it cannot hold `needed` instances. */
function ensureCapacity(
  meshes: (InstancedMesh | null)[],
  level: number,
  needed: number,
  root: Group,
  geometry: BufferGeometry,
  material: MeshStandardNodeMaterial,
  shadows: boolean,
): InstancedMesh {
  const current = meshes[level] ?? null
  if (current && current.instanceMatrix.count >= needed) return current
  const capacity = Math.max(256, Math.ceil(needed * 1.5))
  const mesh = new InstancedMesh(geometry, material, capacity)
  mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(capacity * 3), 3)
  mesh.matrixAutoUpdate = false
  mesh.castShadow = shadows
  mesh.receiveShadow = true
  mesh.count = 0
  if (current) {
    // Keep what this rebuild already wrote.
    mesh.instanceMatrix.array.set(current.instanceMatrix.array)
    mesh.instanceColor.array.set(current.instanceColor!.array)
    root.remove(current)
    current.dispose()
  }
  root.add(mesh)
  meshes[level] = mesh
  return mesh
}

function copyInstances(mesh: InstancedMesh, offset: number, data: RockVariantData, ids: Int32Array, count: number) {
  const matrices = mesh.instanceMatrix.array as Float32Array
  const colors = mesh.instanceColor!.array as Float32Array
  for (let slot = 0; slot < count; slot += 1) {
    const id = ids[slot]
    const from = id * 16
    const to = (offset + slot) * 16
    for (let k = 0; k < 16; k += 1) matrices[to + k] = data.matrices[from + k]
    const tint = (offset + slot) * 3
    colors[tint] = data.colors[id * 3]
    colors[tint + 1] = data.colors[id * 3 + 1]
    colors[tint + 2] = data.colors[id * 3 + 2]
  }
}

function finishLevel(mesh: InstancedMesh, count: number) {
  mesh.count = count
  mesh.visible = count > 0
  if (count === 0) return
  mesh.instanceMatrix.clearUpdateRanges()
  mesh.instanceMatrix.addUpdateRange(0, count * 16)
  mesh.instanceMatrix.needsUpdate = true
  mesh.instanceColor!.clearUpdateRanges()
  mesh.instanceColor!.addUpdateRange(0, count * 3)
  mesh.instanceColor!.needsUpdate = true
  mesh.computeBoundingSphere()
}

function findMesh(root: Object3D): Mesh {
  let found: Mesh | undefined
  root.traverse((child) => {
    if (found) return
    if (child instanceof Mesh) found = child
  })
  if (!found) throw new Error('Rock model has no mesh')
  return found
}
