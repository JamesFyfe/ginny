import { describe, expect, it } from 'vitest'
import {
  armPenetration,
  capsuleBoxDistance,
  capsuleCylinderDistance,
  capsuleDistance,
  capsuleSphereDistance,
  type Capsule,
} from './armClearance.ts'

const alongX = (x0: number, x1: number, r = 0.1): Capsule => ({ a: { x: x0, y: 0, z: 0 }, b: { x: x1, y: 0, z: 0 }, r })

describe('arm clearance', () => {
  it('reports overlap when two capsules cross', () => {
    expect(capsuleDistance(alongX(-1, 1), { a: { x: 0, y: -1, z: 0 }, b: { x: 0, y: 1, z: 0 }, r: 0.1 })).toBeLessThan(0)
    expect(capsuleDistance(alongX(-1, 1), { a: { x: 0, y: 1, z: 0 }, b: { x: 0, y: 2, z: 0 }, r: 0.1 })).toBeGreaterThan(0)
  })

  it('keeps the arm out of the head camera and the landing pad', () => {
    const arm = alongX(-0.4, 0.4, 0.08)
    expect(capsuleSphereDistance(arm, { c: { x: 0, y: 0, z: 0 }, r: 0.2 })).toBeLessThan(0)
    expect(capsuleSphereDistance({ ...arm, a: { x: -0.4, y: 1, z: 0 }, b: { x: 0.4, y: 1, z: 0 } }, { c: { x: 0, y: 0, z: 0 }, r: 0.2 })).toBeGreaterThan(
      0,
    )
    const pad = { x: 0, z: 0, y0: 1.66, y1: 1.95, r: 0.81 }
    expect(capsuleCylinderDistance({ a: { x: 0, y: 1.8, z: 0 }, b: { x: 0.2, y: 1.8, z: 0 }, r: 0.06 }, pad)).toBeLessThan(0)
    expect(capsuleCylinderDistance({ a: { x: 0, y: 2.2, z: 0 }, b: { x: 0.2, y: 2.2, z: 0 }, r: 0.06 }, pad)).toBeGreaterThan(0)
  })

  it('treats the head as the wide camera bar, not a small ball at the tilt joint', () => {
    const head = { min: { x: 0.3, y: 1.76, z: -1.02 }, max: { x: 0.84, y: 2.23, z: -0.41 } }
    const throughFront = { a: { x: 0.4, y: 2.0, z: -1.06 }, b: { x: 0.7, y: 2.0, z: -1.06 }, r: 0.05 }
    const overBar = { a: { x: 0.2, y: 2.4, z: -0.7 }, b: { x: 0.95, y: 2.4, z: -0.7 }, r: 0.08 }
    expect(capsuleBoxDistance(throughFront, head)).toBeLessThan(0)
    expect(capsuleBoxDistance(overBar, head)).toBeGreaterThan(0)
    expect(capsuleSphereDistance(throughFront, { c: { x: 0.57, y: 1.92, z: -0.69 }, r: 0.26 })).toBeGreaterThan(0)
  })

  it('scores a pose that goes through the body or folds through itself', () => {
    const folded: Capsule[] = [
      alongX(0, 0.5, 0.08),
      { a: { x: 0.5, y: 0, z: 0 }, b: { x: 0.5, y: 0.4, z: 0 }, r: 0.08 },
      { a: { x: 0.5, y: 0.4, z: 0 }, b: { x: 0.05, y: 0.05, z: 0 }, r: 0.08 },
    ]
    expect(armPenetration(folded, { capsules: [], spheres: [], cylinders: [], boxes: [] })).toBeGreaterThan(0)
    const throughBody = armPenetration([alongX(-0.2, 0.2, 0.05)], {
      capsules: [],
      spheres: [],
      cylinders: [],
      boxes: [{ min: { x: -1, y: -0.2, z: -1 }, max: { x: 1, y: 0.2, z: 1 } }],
    })
    expect(throughBody).toBeGreaterThan(0)
    expect(capsuleBoxDistance(alongX(-0.2, 0.2, 0.05), { min: { x: -1, y: 1, z: -1 }, max: { x: 1, y: 1.4, z: 1 } })).toBeGreaterThan(0)
  })
})
