import { useGLTF } from '@react-three/drei'
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Color, InstancedMesh, Mesh, Object3D, type Texture } from 'three'
import { MeshStandardNodeMaterial } from 'three/webgpu'
import { float, mix, normalWorld, positionWorld, smoothstep, texture, vec3, vertexColor } from 'three/tsl'
import { modelUrl } from '../config/models.ts'
import { rockAssets } from '../config/rocks.ts'
import { spawnKeepOuts, terrainTuning } from '../config/tuning.ts'
import {
  rockVisibleAtLod,
  scatterRocks,
  type RockBounds,
  type RockInstance,
} from '../game/rocks.ts'
import { terrainHeight } from '../game/terrain.ts'

const dummy = new Object3D()
const tint = new Color()
const lightDust = new Color('#e6d4c0')
const darkDust = new Color('#b89a80')

for (const asset of rockAssets) useGLTF.preload(modelUrl(asset.file))

type RocksProps = {
  lod?: number
  bounds?: RockBounds
  /** Shadow maps stay off until a quality setting turns them on. */
  shadows?: boolean
  /** Tiling sand and pebble detail. Settles on the upper faces. */
  dustMap?: Texture
}

export function Rocks({ lod = 0, bounds, shadows = false, dustMap }: RocksProps) {
  const grouped = useMemo(() => {
    const all = scatterRocks(terrainTuning, rockAssets, bounds, spawnKeepOuts)
    const buckets: RockInstance[][] = rockAssets.map(() => [])
    for (const rock of all) {
      if (!rockVisibleAtLod(rockAssets[rock.asset].role, lod)) continue
      buckets[rock.asset].push(rock)
    }
    return buckets
  }, [bounds, lod])

  return (
    <group>
      {rockAssets.map((asset, index) => (
        <RockVariant
          key={asset.file}
          file={asset.file}
          instances={grouped[index]}
          shadows={shadows}
          dustMap={dustMap}
        />
      ))}
    </group>
  )
}

function RockVariant({
  file,
  instances,
  shadows,
  dustMap,
}: {
  file: string
  instances: RockInstance[]
  shadows: boolean
  dustMap?: Texture
}) {
  const { scene } = useGLTF(modelUrl(file))
  const mesh = useRef<InstancedMesh>(null)
  const source = useMemo(() => findMesh(scene), [scene])
  const geometry = useMemo(() => {
    const next = source.geometry.clone()
    source.updateWorldMatrix(true, false)
    next.applyMatrix4(source.matrixWorld)
    return next
  }, [source])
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

  useEffect(() => {
    return () => {
      geometry.dispose()
      material.dispose()
    }
  }, [geometry, material])

  useLayoutEffect(() => {
    const batch = mesh.current
    if (!batch) return
    for (let index = 0; index < instances.length; index += 1) {
      const rock = instances[index]
      dummy.position.set(rock.x, terrainHeight(rock.x, rock.z, terrainTuning) - rock.sink, rock.z)
      dummy.rotation.set(rock.tilt, rock.yaw, rock.roll)
      dummy.scale.setScalar(rock.scale)
      dummy.updateMatrix()
      batch.setMatrixAt(index, dummy.matrix)
      tint.copy(lightDust).lerp(darkDust, rock.yaw / (Math.PI * 2))
      batch.setColorAt(index, tint)
    }
    batch.instanceMatrix.needsUpdate = true
    if (batch.instanceColor) batch.instanceColor.needsUpdate = true
    batch.computeBoundingSphere()
  }, [instances])

  if (instances.length === 0) return null

  return (
    <instancedMesh
      ref={mesh}
      args={[geometry, material, instances.length]}
      castShadow={shadows}
      receiveShadow={shadows}
    />
  )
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
