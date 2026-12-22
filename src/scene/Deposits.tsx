import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { Color, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three'
import { depositForm, depositScatter, deposits } from '../config/deposits.ts'
import { terrainTuning } from '../config/tuning.ts'
import { depositRemaining } from '../game/deposits.ts'
import { materialById } from '../game/materials.ts'
import { hash2 } from '../game/noise.ts'
import { terrainHeight, terrainNormal } from '../game/terrain.ts'
import { caveMaterial } from './basalt.ts'
import { useCampaign } from '../state/campaign.ts'

const dummy = new Object3D()

/**
 * Instanced mineral beds, grains and veins. A deposit disappears once depleted.
 * Seed from its position so the other deposits stay put when the list shrinks.
 */
export function Deposits() {
  const taken = useCampaign((state) => state.live.deposits)
  const { surface, underground } = useMemo(() => {
    const shown = deposits.filter(deposit => depositRemaining({ deposits: taken }, deposit) > 0)
    return {
      surface: shown.filter(d => d.material !== 'ice'),
      underground: shown.filter(d => d.material === 'ice'),
    }
  }, [taken])
  return <>
    <DepositBed shown={surface} underground={false} />
    <DepositBed shown={underground} underground />
  </>
}

function DepositBed({ shown, underground }: { shown: typeof deposits; underground: boolean }) {
  const total = shown.reduce((sum, deposit) => sum + depositScatter[depositForm(deposit.material)].count, 0)
  const mesh = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => new IcosahedronGeometry(1, 0), [])
  const material = useMemo(() => {
    const stone = underground ? caveMaterial() : new MeshStandardMaterial()
    stone.roughness = 0.8
    return stone
  }, [underground])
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
    const normal = new Vector3()
    const slope = new Quaternion()
    let index = 0
    shown.forEach((deposit) => {
      const form = depositForm(deposit.material)
      const style = depositScatter[form]
      const base = new Color(materialById(deposit.material)?.colour ?? '#777777')
      const seed = Math.round(37 * deposit.x + 53 * deposit.z)
      const yaw = hash2(0, 0, seed) * Math.PI
      const cos = Math.cos(yaw)
      const sin = Math.sin(yaw)
      for (let k = 0; k < style.count; k += 1, index += 1) {
        const r = deposit.radius * 0.8 * Math.sqrt(hash2(k, 1, seed))
        const angle = hash2(k, 2, seed) * Math.PI * 2
        const size = style.minSize + (style.maxSize - style.minSize) * hash2(k, 3, seed) ** 2
        // Wind sorts sand into elongated beds. Gypsum follows a single fracture.
        const along = Math.cos(angle) * r
        let across = Math.sin(angle) * r
        if (form === 'drift') across *= 0.47
        if (form === 'vein') across = 0.25 * Math.sin(along * 1.7) + across * 0.075
        if (form === 'ripple') across = (k % 3 - 1) * 1.1 + 0.2 * Math.sin(along) + across * 0.09
        const x = deposit.x + along * cos + across * sin
        const z = deposit.z - along * sin + across * cos
        const height = size * style.height
        dummy.position.set(x, terrainHeight(x, z, terrainTuning) + height * 0.25, z)
        const tilt = form === 'chunk' ? hash2(k, 4, seed) : 0
        dummy.rotation.set(tilt, yaw + (hash2(k, 5, seed) - 0.5) * 0.7, 0)
        // Apply the bed's slope after the stone's local yaw and tilt.
        normal.copy(terrainNormal(x, z, terrainTuning))
        dummy.quaternion.premultiply(slope.setFromUnitVectors(dummy.up, normal))
        dummy.scale.set(size * style.length, height, size)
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
  return <instancedMesh key={total} ref={mesh} args={[geometry, material, total]} receiveShadow />
}
