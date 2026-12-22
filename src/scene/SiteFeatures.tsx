import { useGLTF } from '@react-three/drei'
import { Suspense, useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import {
  Color,
  IcosahedronGeometry,
  InstancedBufferAttribute,
  InstancedMesh,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  type BufferGeometry,
} from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { float, mix, normalWorld, smoothstep, vec3, vertexColor } from 'three/tsl'
import { modelUrl } from '../config/models.ts'
import { rockAssets } from '../config/rocks.ts'
import {
  floatRock,
  floatRockInstance,
  siteScatters,
  sites,
  spherulePatch,
  spheruleStains,
  allVentifactRocks,
  type SiteScatter,
  ventifactShape,
} from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { hash2 } from '../game/noise.ts'
import { rockOrientation, type RockInstance } from '../game/rocks.ts'
import { heightTile, tileIndex, tileSurfaceHeight } from '../game/heightTiles.ts'
import { createTerrain, terrainHeight } from '../game/terrain.ts'
import { caveMaterial } from './basalt.ts'
import { Deposits } from './Deposits.tsx'
import { rockFullGeometry } from './rockLodGeometry.ts'
import { ventifactGeometry } from './ventifactGeometry.ts'

const dummy = new Object3D()
const scatterTerrain = createTerrain(terrainTuning)

/** Drawn 1 m mesh height, so placeholder stones sit on the ground the player sees. */
function drawnHeight(x: number, z: number): number {
  return tileSurfaceHeight(heightTile(scatterTerrain, tileIndex(x), tileIndex(z)), x, z)
}

/**
 * What the missions point at: the ventifact cluster, the spherule grains and the
 * float rock, and local stone beds and trails. The dust-devil tracks, sand
 * drifts, mineral patches and stain under the spherules are in the ground colour
 * (game/siteGround.ts). The ventifacts and the float rock are also in the
 * collision world, from the same placements (config/sites.ts siteRocks). The
 * resource deposits' placeholder stones (config/deposits.ts)
 * are here too.
 */
export function SiteFeatures() {
  return (
    <group>
      <Spherules />
      {siteScatters.map((scatter) => (
        <Scatter key={`${scatter.site}:${scatter.toward ?? ''}`} scatter={scatter} />
      ))}
      <Deposits />
      <Suspense fallback={null}>
        <SiteRocks />
      </Suspense>
    </group>
  )
}

/** Every patch's grains. */
const grainCount = spheruleStains.reduce((sum, stain) => sum + stain.count, 0)

/** Tiny dark grains on every spherule stain, one instanced mesh. Visual only. */
function Spherules() {
  const mesh = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => new IcosahedronGeometry(1, 1), [])
  const material = useMemo(
    () => new MeshStandardMaterial({ color: spherulePatch.color, roughness: 0.42, metalness: 0.3 }),
    [],
  )
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  useLayoutEffect(() => {
    const grains = mesh.current
    if (!grains) return
    let index = 0
    for (const [patch, stain] of spheruleStains.entries()) {
      for (let k = 0; k < stain.count; k += 1, index += 1) {
        // Denser in the middle, thinning to the edge.
        const seed = 401 + patch * 37
        const r = stain.radius * Math.pow(hash2(k, 1, seed), 0.7)
        const angle = hash2(k, 2, seed) * Math.PI * 2
        const size = spherulePatch.minSize + (spherulePatch.maxSize - spherulePatch.minSize) * hash2(k, 3, seed) ** 2
        const x = stain.x + Math.cos(angle) * r
        const z = stain.z + Math.sin(angle) * r
        dummy.position.set(x, terrainHeight(x, z, terrainTuning) + size * 0.4, z)
        dummy.rotation.set(0, 0, 0)
        dummy.scale.setScalar(size)
        dummy.updateMatrix()
        grains.setMatrixAt(index, dummy.matrix)
      }
    }
    grains.instanceMatrix.needsUpdate = true
    grains.computeBoundingSphere()
  }, [])

  return <instancedMesh ref={mesh} args={[geometry, material, grainCount]} receiveShadow />
}

/** Placeholder stones at one site: a cloud, or a line toward another site with a boulder at its head. */
function Scatter({ scatter }: { scatter: SiteScatter }) {
  const mesh = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => new IcosahedronGeometry(1, 1), [])
  const material = useMemo(() => {
    const stone = scatter.site === 'the-choke' ? caveMaterial() : new MeshStandardMaterial()
    stone.color.set(scatter.color)
    stone.roughness = 0.85
    return stone
  }, [scatter])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )
  const total = scatter.count + (scatter.boulder ? 1 : 0)

  useLayoutEffect(() => {
    const stones = mesh.current
    if (!stones) return
    const site = sites[scatter.site]
    const end = scatter.toward ? sites[scatter.toward] : null
    const seed = Math.round(Math.abs(site.x * 7 + site.z * 3))
    for (let index = 0; index < scatter.count; index += 1) {
      const size = scatter.minSize + (scatter.maxSize - scatter.minSize) * hash2(index, 3, seed) ** 2
      let x: number
      let z: number
      if (end) {
        // Along the track, wobbling across it.
        const t = hash2(index, 1, seed)
        const across = (hash2(index, 2, seed) - 0.5) * 2 * scatter.radius
        const dx = end.x - site.x
        const dz = end.z - site.z
        const length = Math.hypot(dx, dz) || 1
        x = site.x + dx * t - (dz / length) * across
        z = site.z + dz * t + (dx / length) * across
      } else {
        const inner = scatter.inner ?? 0
        const r = inner + (scatter.radius - inner) * Math.sqrt(hash2(index, 1, seed))
        const angle = hash2(index, 2, seed) * Math.PI * 2
        x = site.x + Math.cos(angle) * r
        z = site.z + Math.sin(angle) * r
      }
      dummy.position.set(x, drawnHeight(x, z) + size * 0.45, z)
      dummy.rotation.set(hash2(index, 4, seed) * 3, hash2(index, 5, seed) * 3, 0)
      dummy.scale.set(size * 1.15, size * 0.85, size)
      dummy.updateMatrix()
      stones.setMatrixAt(index, dummy.matrix)
    }
    if (scatter.boulder) {
      const r = scatter.boulder
      dummy.position.set(site.x, terrainHeight(site.x, site.z, terrainTuning) + r * 0.6, site.z)
      dummy.rotation.set(0.3, 0.8, 0.1)
      dummy.scale.set(r, r * 0.85, r * 1.1)
      dummy.updateMatrix()
      stones.setMatrixAt(scatter.count, dummy.matrix)
    }
    stones.instanceMatrix.needsUpdate = true
    stones.computeBoundingSphere()
  }, [scatter])

  return <instancedMesh ref={mesh} args={[geometry, material, total]} receiveShadow />
}

const ventifactAssets = [...new Set(allVentifactRocks.map((rock) => rock.asset))]
const siteFiles = [...ventifactAssets.map((asset) => rockAssets[asset].file), rockAssets[floatRockInstance.asset].file]
const siteUrls = siteFiles.map((file) => modelUrl(file))

function findMesh(root: Object3D): Mesh {
  let found: Mesh | undefined
  root.traverse((child) => {
    if (!found && child instanceof Mesh) found = child
  })
  if (!found) throw new Error('Rock model has no mesh')
  return found
}

function placeRock(rock: RockInstance) {
  const ground = terrainHeight(rock.x, rock.z, terrainTuning)
  const turn = rockOrientation(rock, (x, z) => terrainHeight(x, z, terrainTuning), rockAssets[rock.asset].radius * rock.scale, ground)
  dummy.position.set(rock.x, ground - rock.sink, rock.z)
  dummy.quaternion.set(turn.x, turn.y, turn.z, turn.w)
  dummy.scale.setScalar(rock.scale)
  dummy.updateMatrix()
}

/** Ventifacts, one instanced mesh per asset, and the float rock. Same poses as their colliders. */
function SiteRocks() {
  const gltfs = useGLTF(siteUrls)
  const fulls = useMemo(() => gltfs.map((gltf) => rockFullGeometry(findMesh(gltf.scene))), [gltfs])

  const fluted = useMemo(
    () => ventifactAssets.map((_, index) => ventifactGeometry(fulls[index], ventifactShape)),
    [fulls],
  )
  useEffect(() => () => fluted.forEach((geometry) => geometry.dispose()), [fluted])

  const materials = useMemo(() => {
    const ventifact = new MeshStandardNodeMaterial()
    // Same calming of the baked red as the scattered rocks, a shade paler and
    // smoother where the sand has polished it.
    const raw = vertexColor()
    const calmed = vec3(mix(raw.r, raw.g, 0.62), raw.g, mix(raw.b, raw.g, 0.4))
    ventifact.colorNode = calmed.mul(1.08)
    ventifact.roughness = 0.72
    ventifact.metalness = 0

    const boulder = new MeshStandardNodeMaterial()
    const dark = new Color(floatRock.color)
    const shade = raw.g.mul(0.6).add(0.7)
    const body = vec3(dark.r, dark.g, dark.b).mul(shade)
    // Dust only settles on the top.
    const dust = vec3(0.42, 0.29, 0.2)
    boulder.colorNode = mix(body, dust, smoothstep(float(0.6), float(0.98), normalWorld.y).mul(0.4))
    boulder.roughness = 0.5
    boulder.metalness = 0.12
    return { ventifact, boulder }
  }, [])
  useEffect(
    () => () => {
      materials.ventifact.dispose()
      materials.boulder.dispose()
    },
    [materials],
  )

  return (
    <>
      {ventifactAssets.map((asset, index) => (
        <VentifactBatch
          key={asset}
          geometry={fluted[index]}
          material={materials.ventifact}
          rocks={allVentifactRocks.filter((rock) => rock.asset === asset)}
        />
      ))}
      <FloatRock geometry={fulls[fulls.length - 1]} material={materials.boulder} />
    </>
  )
}

function VentifactBatch({
  geometry,
  material,
  rocks,
}: {
  geometry: BufferGeometry
  material: MeshStandardNodeMaterial
  rocks: readonly RockInstance[]
}) {
  const mesh = useRef<InstancedMesh>(null)
  useLayoutEffect(() => {
    const batch = mesh.current
    if (!batch) return
    const tints = new Float32Array(rocks.length * 3)
    const tint = new Color()
    rocks.forEach((rock, index) => {
      placeRock(rock)
      batch.setMatrixAt(index, dummy.matrix)
      tint.set('#e2d2c0').lerp(new Color('#c4a88e'), hash2(index, rock.asset, 77))
      tint.toArray(tints, index * 3)
    })
    batch.instanceColor = new InstancedBufferAttribute(tints, 3)
    batch.instanceMatrix.needsUpdate = true
    batch.computeBoundingSphere()
  }, [rocks])
  return <instancedMesh ref={mesh} args={[geometry, material, rocks.length]} receiveShadow />
}

function FloatRock({ geometry, material }: { geometry: BufferGeometry; material: MeshStandardNodeMaterial }) {
  const mesh = useRef<Mesh>(null)
  useLayoutEffect(() => {
    const rock = mesh.current
    if (!rock) return
    placeRock(floatRockInstance)
    rock.matrix.copy(dummy.matrix)
    rock.matrixWorldNeedsUpdate = true
  }, [])
  return <mesh ref={mesh} geometry={geometry} material={material} matrixAutoUpdate={false} receiveShadow />
}

for (const url of siteUrls) useGLTF.preload(url)
