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
  boulderTrack,
  floatRock,
  floatRockInstance,
  siteScatters,
  sites,
  trackBoulder,
  allVentifactRocks,
  type SiteScatter,
  ventifactShape,
} from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { hash2 } from '../game/noise.ts'
import { rockOrientation, type RockInstance } from '../game/rocks.ts'
import { trackCurve } from '../game/siteGround.ts'
import { heightTile, tileIndex, tileSurfaceHeight } from '../game/heightTiles.ts'
import { createTerrain, terrainHeight } from '../game/terrain.ts'
import { caveMaterial } from './basalt.ts'
import { reportLoading } from '../state/loading.ts'
import { Deposits } from './Deposits.tsx'
import { rockFullGeometry } from './rockLodGeometry.ts'
import { SiteDust } from './SiteDust.tsx'
import { ventifactGeometry } from './ventifactGeometry.ts'

const dummy = new Object3D()
const scatterTerrain = createTerrain(terrainTuning)

/** Drawn 1 m mesh height, so placeholder stones sit on the ground the player sees. */
function drawnHeight(x: number, z: number): number {
  return tileSurfaceHeight(heightTile(scatterTerrain, tileIndex(x), tileIndex(z)), x, z)
}

/**
 * What the missions point at: the ventifact cluster, the float rock, the boulder
 * and its track, and local stone beds and trails. The dust-devil tracks, the boulder's
 * furrow and the mineral patches are in the ground colour (game/siteGround.ts). The
 * ventifacts and the two boulders are also in the collision world, from the same
 * placements (config/sites.ts siteRocks). The resource deposits (config/deposits.ts),
 * the patches missions sample among them, are here too, and the dust that lies on a
 * site until Ginny blows it away (SiteDust.tsx).
 */
export function SiteFeatures() {
  return (
    <group>
      <BoulderTrack />
      {siteScatters.map((scatter) => (
        <Scatter key={`${scatter.site}:${scatter.toward ?? ''}`} scatter={scatter} />
      ))}
      <Deposits />
      <SiteDust />
      <Suspense fallback={null}>
        <SiteRocks />
      </Suspense>
    </group>
  )
}

const furrow = trackCurve(boulderTrack.points)

/** The stones thrown out of the boulder's furrow, along both sides of it. The boulder itself is a solid site rock. */
function BoulderTrack() {
  const mesh = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => new IcosahedronGeometry(1, 1), [])
  const material = useMemo(() => new MeshStandardMaterial({ color: boulderTrack.stoneColor, roughness: 0.9 }), [])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  useLayoutEffect(() => {
    const stones = mesh.current
    if (!stones) return
    const { from, to } = boulderTrack.stoneSpread
    for (let k = 0; k < boulderTrack.stones; k += 1) {
      const at = hash2(k, 1, 623) * (furrow.length - 1.001)
      const a = furrow[Math.floor(at)]
      const b = furrow[Math.floor(at) + 1]
      const length = Math.hypot(b.x - a.x, b.z - a.z) || 1
      const side = (hash2(k, 2, 623) < 0.5 ? -1 : 1) * (from + (to - from) * hash2(k, 3, 623) ** 1.6)
      const size = boulderTrack.minSize + (boulderTrack.maxSize - boulderTrack.minSize) * hash2(k, 4, 623) ** 2
      const x = a.x + (b.x - a.x) * (at % 1) - ((b.z - a.z) / length) * side
      const z = a.z + (b.z - a.z) * (at % 1) + ((b.x - a.x) / length) * side
      dummy.position.set(x, drawnHeight(x, z) + size * 0.3, z)
      dummy.rotation.set(hash2(k, 5, 623) * 3, hash2(k, 6, 623) * 3, 0)
      dummy.scale.set(size * 1.2, size * 0.8, size)
      dummy.updateMatrix()
      stones.setMatrixAt(k, dummy.matrix)
    }
    stones.instanceMatrix.needsUpdate = true
    stones.computeBoundingSphere()
    // A new geometry or material makes a new mesh, as a hot reload does. Unplaced, its stones
    // all sit at the origin at full size: one big round rock in front of Percy.
  }, [geometry, material])

  return <instancedMesh ref={mesh} args={[geometry, material, boulderTrack.stones]} receiveShadow />
}

/** Placeholder stones at one site: a cloud, or a line toward another site. */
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
  const total = scatter.count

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
    stones.instanceMatrix.needsUpdate = true
    stones.computeBoundingSphere()
    // The mesh is new when these are: see BoulderTrack.
  }, [scatter, geometry, material])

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

/** Ventifacts, one instanced mesh per asset, and the two lone boulders. Same poses as their colliders. */
function SiteRocks() {
  const gltfs = useGLTF(siteUrls)
  useEffect(() => reportLoading('sites'), [])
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
      <LoneBoulder rock={floatRockInstance} geometry={fulls[fulls.length - 1]} material={materials.boulder} />
      <LoneBoulder rock={trackBoulder} geometry={fulls[fulls.length - 1]} material={materials.boulder} />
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

function LoneBoulder({ rock: placedRock, geometry, material }: { rock: RockInstance; geometry: BufferGeometry; material: MeshStandardNodeMaterial }) {
  const mesh = useRef<Mesh>(null)
  useLayoutEffect(() => {
    const rock = mesh.current
    if (!rock) return
    placeRock(placedRock)
    rock.matrix.copy(dummy.matrix)
    rock.matrixWorldNeedsUpdate = true
  }, [placedRock])
  return <mesh ref={mesh} geometry={geometry} material={material} matrixAutoUpdate={false} receiveShadow />
}

for (const url of siteUrls) useGLTF.preload(url)
