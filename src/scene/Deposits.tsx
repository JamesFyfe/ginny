import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Color, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, Object3D } from 'three'
import { deposits } from '../config/deposits.ts'
import { terrainTuning } from '../config/tuning.ts'
import { depositRemaining } from '../game/deposits.ts'
import { materialById } from '../game/materials.ts'
import { hash2 } from '../game/noise.ts'
import { terrainHeight } from '../game/terrain.ts'
import { useCampaign } from '../state/campaign.ts'

/** Stones drawn per deposit: small grains for scoop deposits, fewer bigger chunks for rock and ice. */
const look = {
  scoop: { count: 70, minSize: 0.03, maxSize: 0.08 },
  drill: { count: 14, minSize: 0.12, maxSize: 0.3 },
} as const

const dummy = new Object3D()

/**
 * Placeholder art for the resource deposits (config/deposits.ts): a cloud of stones
 * in the material's colour inside each sampling circle. Visual only. A deposit
 * with nothing left to sample is not drawn.
 */
export function Deposits() {
  const taken = useCampaign((state) => state.live.deposits)
  const shown = useMemo(() => deposits.filter((deposit) => depositRemaining({ deposits: taken }, deposit) > 0), [taken])
  const total = shown.reduce((sum, deposit) => sum + look[deposit.tool].count, 0)
  const mesh = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => new IcosahedronGeometry(1, 0), [])
  const material = useMemo(() => new MeshStandardMaterial({ roughness: 0.8 }), [])
  useEffect(
    () => () => {
      geometry.dispose()
      material.dispose()
    },
    [geometry, material],
  )

  useLayoutEffect(() => {
    const stones = mesh.current
    if (!stones || total === 0) return
    const tints = new Float32Array(total * 3)
    const tint = new Color()
    let index = 0
    shown.forEach((deposit, d) => {
      const style = look[deposit.tool]
      const base = new Color(materialById(deposit.material)?.colour ?? '#777777')
      const seed = 911 + d * 53
      for (let k = 0; k < style.count; k += 1, index += 1) {
        const r = deposit.radius * 0.8 * Math.sqrt(hash2(k, 1, seed))
        const angle = hash2(k, 2, seed) * Math.PI * 2
        const size = style.minSize + (style.maxSize - style.minSize) * hash2(k, 3, seed) ** 2
        const x = deposit.x + Math.cos(angle) * r
        const z = deposit.z + Math.sin(angle) * r
        dummy.position.set(x, terrainHeight(x, z, terrainTuning) + size * 0.3, z)
        dummy.rotation.set(hash2(k, 4, seed) * 3, hash2(k, 5, seed) * 3, 0)
        dummy.scale.set(size, size * 0.7, size * 1.1)
        dummy.updateMatrix()
        stones.setMatrixAt(index, dummy.matrix)
        tint.copy(base).multiplyScalar(0.85 + 0.3 * hash2(k, 6, seed))
        tint.toArray(tints, index * 3)
      }
    })
    stones.instanceColor = new InstancedBufferAttribute(tints, 3)
    stones.instanceMatrix.needsUpdate = true
    stones.computeBoundingSphere()
  }, [shown, total])

  if (total === 0) return null
  // Keyed on the count: an instanced mesh cannot grow or shrink.
  return <instancedMesh key={total} ref={mesh} args={[geometry, material, total]} />
}
