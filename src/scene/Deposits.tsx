import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three'
import { depositById, depositForm, depositScatter, deposits, storeTuning, type Deposit } from '../config/deposits.ts'
import { terrainTuning } from '../config/tuning.ts'
import { depositRemaining } from '../game/deposits.ts'
import { materialById } from '../game/materials.ts'
import { groundColor } from '../game/groundColor.ts'
import { hash2 } from '../game/noise.ts'
import { terrainHeight, terrainNormal } from '../game/terrain.ts'
import { caveMaterial } from './basalt.ts'
import { useCampaign } from '../state/campaign.ts'
import { useFlightHud } from './hud.ts'

const dummy = new Object3D()

/**
 * Instanced mineral beds, grains and veins. A deposit fades away once sampled; ones
 * already used up when the game loads are simply not there.
 * Seed from its position so the other deposits stay put when the list shrinks.
 */
export function Deposits() {
  // The spent ones as one string, so the beds rebuild only when a deposit comes or goes.
  const spent = useCampaign((state) => deposits.filter((deposit) => !depositRemaining(state.live, deposit)).map((deposit) => deposit.id).join())
  const { surface, underground } = useMemo(() => {
    const gone = new Set(spent.split(','))
    const shown = deposits.filter((deposit) => !gone.has(deposit.id))
    return {
      surface: shown.filter(d => d.material !== 'ice'),
      underground: shown.filter(d => d.material === 'ice'),
    }
  }, [spent])
  const [last, setLast] = useState(spent)
  const [fading, setFading] = useState<Deposit[]>([])
  if (spent !== last) {
    // Adjusted while rendering, so the stones never blink out for a frame first.
    const before = new Set(last.split(','))
    const now = new Set(spent.split(','))
    const fresh = [...now].filter((id) => !before.has(id)).flatMap((id) => depositById(id) ?? [])
    setLast(spent)
    // A reset to the last save brings a bed back whole, and one sample uses up one bed:
    // several at once is another campaign loading.
    setFading([...fading.filter((deposit) => now.has(deposit.id)), ...(fresh.length === 1 ? fresh : [])])
  }
  return <>
    {fading.map((deposit) => (
      <FadingBed key={deposit.id} deposit={deposit} onGone={() => setFading((list) => list.filter((item) => item !== deposit))} />
    ))}
    <DepositBed shown={surface} underground={false} />
    <DepositBed shown={underground} underground />
  </>
}

/** A bed just sampled: it stays a while, then its stones slowly go see-through and it is gone. Holds while the game is paused. */
function FadingBed({ deposit, onGone }: { deposit: Deposit; onGone: () => void }) {
  const shown = useMemo(() => [deposit], [deposit])
  const opacity = useRef(1)
  const age = useRef(0)
  useFrame((_, dt) => {
    if (useFlightHud.getState().paused || opacity.current <= 0) return
    age.current += Math.min(dt, 0.1)
    opacity.current = Math.min(1, Math.max(0, 1 - (age.current - storeTuning.fadeDelaySeconds) / storeTuning.fadeSeconds))
    if (opacity.current === 0) onGone()
  })
  return <DepositBed shown={shown} underground={deposit.material === 'ice'} opacity={opacity} />
}

function DepositBed({ shown, underground, opacity }: { shown: readonly Deposit[]; underground: boolean; opacity?: { readonly current: number } }) {
  const total = shown.reduce((sum, deposit) => sum + depositScatter[depositForm(deposit.material)].count, 0)
  const mesh = useRef<InstancedMesh>(null)
  const geometry = useMemo(() => new IcosahedronGeometry(1, 0), [])
  const material = useMemo(() => {
    const stone = underground ? caveMaterial() : new MeshStandardMaterial()
    stone.roughness = 0.8
    stone.transparent = opacity !== undefined
    return stone
  }, [underground, opacity])
  useFrame(() => {
    if (opacity) material.opacity = opacity.current
  })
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
    const ground = new Color()
    const around = new Float32Array(3)
    const normal = new Vector3()
    const slope = new Quaternion()
    let index = 0
    shown.forEach((deposit) => {
      const form = depositForm(deposit.material)
      const style = depositScatter[form]
      const base = new Color(materialById(deposit.material)?.colour ?? '#777777')
      // The stones lean toward the ground they lie on, so a bed is there to find without shining.
      groundColor(deposit.x, deposit.z, terrainNormal(deposit.x, deposit.z, terrainTuning), terrainTuning, around, 0, terrainHeight(deposit.x, deposit.z, terrainTuning))
      base.lerp(ground.fromArray(around), storeTuning.groundBlends[deposit.material] ?? storeTuning.groundBlend)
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
