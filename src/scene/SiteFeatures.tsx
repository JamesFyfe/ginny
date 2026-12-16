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
  sites,
  spherulePatch,
  ventifactRocks,
  ventifactShape,
} from '../config/sites.ts'
import { terrainTuning } from '../config/tuning.ts'
import { hash2 } from '../game/noise.ts'
import { rockOrientation, type RockInstance } from '../game/rocks.ts'
import { terrainHeight } from '../game/terrain.ts'
import { rockFullGeometry } from './rockLodGeometry.ts'
import { UmbraTube } from './UmbraTube.tsx'
import { ventifactGeometry } from './ventifactGeometry.ts'

const dummy = new Object3D()

/**
 * What the Silt Flats missions point at: the ventifact cluster, the spherule
 * grains and the float rock. The dust-devil tracks and the stain
 * under the spherules are in the ground colour (game/siteGround.ts). The
 * ventifacts and the float rock are also in the collision world, from the same
 * placements (config/sites.ts siteRocks). Umbra Tube's roof is here too.
 */
export function SiteFeatures() {
  return (
    <group>
      <Spherules />
      <UmbraTube />
      <Suspense fallback={null}>
        <SiteRocks />
      </Suspense>
    </group>
  )
}

/** Tiny dark grains, one instanced mesh. Visual only. */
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
    const site = sites.spherules
    for (let index = 0; index < spherulePatch.count; index += 1) {
      // Denser in the middle, thinning to the edge.
      const r = spherulePatch.radius * Math.pow(hash2(index, 1, 401), 0.7)
      const angle = hash2(index, 2, 401) * Math.PI * 2
      const size =
        spherulePatch.minSize + (spherulePatch.maxSize - spherulePatch.minSize) * hash2(index, 3, 401) ** 2
      const x = site.x + Math.cos(angle) * r
      const z = site.z + Math.sin(angle) * r
      dummy.position.set(x, terrainHeight(x, z, terrainTuning) + size * 0.4, z)
      dummy.rotation.set(0, 0, 0)
      dummy.scale.setScalar(size)
      dummy.updateMatrix()
      grains.setMatrixAt(index, dummy.matrix)
    }
    grains.instanceMatrix.needsUpdate = true
    grains.computeBoundingSphere()
  }, [])

  return <instancedMesh ref={mesh} args={[geometry, material, spherulePatch.count]} />
}

const ventifactAssets = [...new Set(ventifactRocks.map((rock) => rock.asset))]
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
          rocks={ventifactRocks.filter((rock) => rock.asset === asset)}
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
  return <instancedMesh ref={mesh} args={[geometry, material, rocks.length]} />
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
  return <mesh ref={mesh} geometry={geometry} material={material} matrixAutoUpdate={false} />
}

for (const url of siteUrls) useGLTF.preload(url)
