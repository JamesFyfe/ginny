import { describe, expect, it } from 'vitest'
import { roverVisitTuning as tuning } from '../config/rover.ts'
import { stepVisit, withVisit, type RoverVisit } from './roverVisit.ts'

/** Route pose facing north (nose is -z, so yaw 0 points the nose at -z). */
const route = { x: 0, z: 0, yaw: 0 }

function run(craft: { x: number; z: number } | null, seconds: number, from?: RoverVisit) {
  let visit = from
  for (let t = 0; t < seconds; t += 0.05) visit = stepVisit(visit, route, craft, 0.05)
  return visit
}

function facing(visit: RoverVisit | undefined, craft: { x: number; z: number }) {
  const pose = withVisit(route, visit)
  const noseX = -Math.sin(pose.yaw)
  const noseZ = -Math.cos(pose.yaw)
  const dx = craft.x - pose.x
  const dz = craft.z - pose.z
  return (noseX * dx + noseZ * dz) / Math.hypot(dx, dz)
}

describe('stepVisit', () => {
  it('turns to face Ginny parked beside it, then drives up to the standoff', () => {
    const craft = { x: 4.5, z: 0 }
    const visit = run(craft, 30)
    const pose = withVisit(route, visit)
    expect(facing(visit, craft)).toBeGreaterThan(0.999)
    expect(Math.hypot(craft.x - pose.x, craft.z - pose.z)).toBeCloseTo(tuning.standoff, 1)
    expect(visit?.moving).toBe(false)
  })

  it('turns before it drives when there is room, so it never crabs toward her', () => {
    const craft = { x: 4.5, z: 0 }
    let visit: RoverVisit | undefined
    for (let t = 0; t < 1; t += 0.05) visit = stepVisit(visit, route, craft, 0.05)
    expect(Math.hypot(visit!.x, visit!.z)).toBe(0)
    expect(Math.abs(visit!.yaw)).toBeGreaterThan(0)
  })

  it('backs off along the line first when she is too close to turn', () => {
    const craft = { x: 2, z: 0 }
    let visit: RoverVisit | undefined
    for (let t = 0; t < 0.5; t += 0.05) visit = stepVisit(visit, route, craft, 0.05)
    expect(visit!.yaw).toBe(0)
    expect(visit!.x).toBeLessThan(0)
    const settled = run(craft, 30)
    expect(facing(settled, craft)).toBeGreaterThan(0.999)
  })

  it('never strays past maxOffset from its route', () => {
    const craft = { x: 0, z: -(tuning.maxOffset + tuning.standoff + 2) }
    const visit = run(craft, 40)
    expect(Math.hypot(visit!.x, visit!.z)).toBeLessThanOrEqual(tuning.maxOffset + 1e-6)
  })

  it('goes back to its route and clears the visit once she leaves', () => {
    const craft = { x: 4.5, z: 0 }
    const visited = run(craft, 30)
    expect(visited).toBeDefined()
    expect(run(null, 30, visited)).toBeUndefined()
  })

  it('does nothing with nobody to visit', () => {
    expect(stepVisit(undefined, route, null, 0.05)).toBeUndefined()
  })
})
