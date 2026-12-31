import { expect, it } from 'vitest'
import { clearPickup, showPickup, usePickup } from './pickup.ts'

it('shows workshop material for both mission and free samples, replacing a pickup still fading', () => {
  showPickup({ missionId: 'the-oldest-mud', sampleId: 'quarry-mud' })
  const core = usePickup.getState().show!
  expect(core.fieldName).toBe('Crater wall mudstone')
  expect(core.material.name).toBe('Clay')
  showPickup({ missionId: '', sampleId: 'hematite', depositId: 'quarry-nodules' })
  clearPickup(core.id)
  const nodules = usePickup.getState().show!
  expect(nodules.fieldName).toBe('Unknown sample')
  expect(nodules.material.name).toBe('Hematite spherules')
  clearPickup(nodules.id)
  expect(usePickup.getState().show).toBeNull()
})
