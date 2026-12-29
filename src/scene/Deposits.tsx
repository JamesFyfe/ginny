import { useEffect, useLayoutEffect, useMemo, useRef } from 'react'
import { useFrame } from '@react-three/fiber'
import { Color, Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedMesh, MeshStandardMaterial, Object3D, Quaternion, Vector3 } from 'three'
import { depositForm, depositScatter, deposits, storeTuning, type Deposit } from '../config/deposits.ts'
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

/** Beds that can fade at once, on open ground and in the lava tube. One more takes the place of the oldest. */
const fadingSlots = { surface: 3, underground: 1 } as const

/**
 * Instanced mineral beds, grains and veins. A deposit fades away once sampled; ones
 * already used up when the game loads are simply not there.
 * Every bed is laid out and every mesh made once, when the scene loads: a new instanced mesh costs
 * a shader, and laying the beds out takes the ground under thousands of stones, so doing
 * either as a sample is taken would drop frames.
 */
export function Deposits() {
  // The spent ones as one string, so this runs only when a deposit comes or goes.
  const spent = useCampaign((state) => deposits.filter((deposit) => !depositRemaining(state.live, deposit)).map((deposit) => deposit.id).join())
  const beds = useMemo(() => [
    new Beds(deposits.filter((deposit) => deposit.material !== 'ice'), false, fadingSlots.surface),
    new Beds(deposits.filter((deposit) => deposit.material === 'ice'), true, fadingSlots.underground),
  ], [])
  const last = useRef<ReadonlySet<string> | null>(null)
  useLayoutEffect(() => {
    const gone = new Set(spent.split(','))
    const before = last.current
    last.current = gone
    // A reset to the last save brings a bed back whole, and one sample uses up one bed:
    // several at once is another campaign loading.
    const fresh = before ? [...gone].filter((id) => id !== '' && !before.has(id)) : []
    for (const each of beds) each.show(gone, fresh.length === 1 ? fresh[0] : null)
  }, [spent, beds])
  useFrame((_, dt) => {
    if (!useFlightHud.getState().paused) for (const each of beds) each.fade(Math.min(dt, 0.1))
  })
  useEffect(() => () => {
    for (const each of beds) each.dispose()
  }, [beds])
  return <>{beds.map((each, index) => <primitive key={index} object={each.group} />)}</>
}

type StoneMaterial = MeshStandardMaterial | ReturnType<typeof caveMaterial>

/** The stones of one bed just sampled: they stay a while, then slowly go see-through. */
type FadingBed = { mesh: InstancedMesh; material: StoneMaterial; deposit: string | null; age: number }

/** Every bed under the same light, in one mesh, with a few more meshes for the ones fading away. */
class Beds {
  readonly group = new Group()
  private readonly geometry = new IcosahedronGeometry(1, 0)
  private readonly whole: InstancedMesh
  private readonly wholeMaterial: StoneMaterial
  private readonly fading: FadingBed[]
  /** Where each bed's stones are in the mesh. */
  private readonly ranges = new Map<string, { start: number; count: number }>()
  /** Every bed's matrices, spent or not. A spent bed's are zeros in the mesh. */
  private readonly laid: Float32Array
  private readonly hidden = new Set<string>()

  constructor(shown: readonly Deposit[], underground: boolean, slots: number) {
    let total = 0
    for (const deposit of shown) {
      const { count } = depositScatter[depositForm(deposit.material)]
      this.ranges.set(deposit.id, { start: total, count })
      total += count
    }
    this.wholeMaterial = stoneMaterial(underground)
    this.whole = new InstancedMesh(this.geometry, this.wholeMaterial, total)
    this.whole.receiveShadow = true
    layOut(this.whole, shown)
    this.laid = new Float32Array(this.whole.instanceMatrix.array)
    this.group.add(this.whole)
    const most = Math.max(...Object.values(depositScatter).map((style) => style.count))
    this.fading = Array.from({ length: slots }, () => {
      const material = stoneMaterial(underground)
      material.transparent = true
      const mesh = new InstancedMesh(this.geometry, material, most)
      mesh.receiveShadow = true
      // Always drawn, with nothing to see until a bed fades, so its shader is ready before the first sample.
      mesh.frustumCulled = false
      mesh.instanceMatrix.array.fill(0)
      mesh.instanceColor = new InstancedBufferAttribute(new Float32Array(most * 3), 3)
      this.group.add(mesh)
      return { mesh, material, deposit: null, age: 0 }
    })
  }

  /** Takes the `gone` beds away and puts back any that are not. `sampled` was used up just now, and fades. */
  show(gone: ReadonlySet<string>, sampled: string | null) {
    const matrices = this.whole.instanceMatrix.array
    for (const [id, { start, count }] of this.ranges) {
      if (gone.has(id) === this.hidden.has(id)) continue
      if (gone.has(id)) {
        this.hidden.add(id)
        matrices.fill(0, start * 16, (start + count) * 16)
        if (id === sampled) this.startFade(id)
      } else {
        this.hidden.delete(id)
        matrices.set(this.laid.subarray(start * 16, (start + count) * 16), start * 16)
        for (const slot of this.fading) if (slot.deposit === id) clear(slot)
      }
      this.whole.instanceMatrix.needsUpdate = true
    }
  }

  private startFade(id: string) {
    const { start, count } = this.ranges.get(id)!
    const slot = this.fading.find((each) => each.deposit === null) ?? this.fading.reduce((a, b) => (b.age > a.age ? b : a))
    clear(slot)
    slot.deposit = id
    slot.mesh.instanceMatrix.array.set(this.laid.subarray(start * 16, (start + count) * 16))
    const colors = this.whole.instanceColor!.array as Float32Array
    slot.mesh.instanceColor!.array.set(colors.subarray(start * 3, (start + count) * 3))
    slot.mesh.instanceColor!.needsUpdate = true
  }

  /** `dt` more real seconds have gone by. */
  fade(dt: number) {
    for (const slot of this.fading) {
      if (slot.deposit === null) continue
      slot.age += dt
      const left = 1 - (slot.age - storeTuning.fadeDelaySeconds) / storeTuning.fadeSeconds
      if (left <= 0) clear(slot)
      else slot.material.opacity = Math.min(1, left)
    }
  }

  dispose() {
    for (const mesh of [this.whole, ...this.fading.map((slot) => slot.mesh)]) mesh.dispose()
    for (const material of [this.wholeMaterial, ...this.fading.map((slot) => slot.material)]) material.dispose()
    this.geometry.dispose()
  }
}

function clear(slot: FadingBed) {
  slot.deposit = null
  slot.age = 0
  slot.material.opacity = 1
  slot.mesh.instanceMatrix.array.fill(0)
  slot.mesh.instanceMatrix.needsUpdate = true
}

function stoneMaterial(underground: boolean): StoneMaterial {
  const stone = underground ? caveMaterial() : new MeshStandardMaterial()
  stone.roughness = 0.8
  return stone
}

/** Places and colours every stone. Seeded from each bed's position, so the others stay put when the list changes. */
function layOut(stones: InstancedMesh, shown: readonly Deposit[]) {
  const tints = new Float32Array(stones.count * 3)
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
  stones.computeBoundingSphere()
}
