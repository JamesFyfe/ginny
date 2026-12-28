import { create } from 'zustand'
import { sampleMaterial, sampleName, type CarriedSample } from '../game/lab.ts'
import { materialById, type MaterialDef } from '../game/materials.ts'

type PickupShow = { id: number; material: MaterialDef; fieldName: string }
export const usePickup = create<{ show: PickupShow | null }>(() => ({ show: null }))

let nextId = 1

/** Mission samples and free deposits both show the material that goes into the store. */
export function showPickup(sample: CarriedSample): void {
  const material = materialById(sampleMaterial(sample) ?? sample.sampleId)
  const fieldName = sample.depositId ? 'Unknown sample' : sampleName(sample.sampleId)
  if (material) usePickup.setState({ show: { id: nextId++, material, fieldName } })
}

export function clearPickup(id: number): void {
  if (usePickup.getState().show?.id === id) usePickup.setState({ show: null })
}
