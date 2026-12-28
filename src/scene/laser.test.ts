import { SpotLight } from 'three'
import { describe, expect, it } from 'vitest'
import { laserTuning } from '../config/laser.ts'
import { createLaser } from './laser.ts'

describe('landing laser light', () => {
  it('keeps to its dot down to touchdown, and never lights its whole cone', () => {
    const laser = createLaser()
    const light = laser.group.children.find((child) => child instanceof SpotLight)
    // The renderer drops the pattern on surfaces nearer than the shadow camera's near plane, or past its far one.
    expect(light?.shadow.camera.near).toBeLessThan(laserTuning.at.y / 4)
    expect(light?.distance).toBeGreaterThan(laserTuning.height.none + laserTuning.at.y)
    laser.dispose()
  })
})
