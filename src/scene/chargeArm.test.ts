import { describe, expect, it } from 'vitest'
import { roverChargeArmTuning, roverPadTuning } from '../config/rover.ts'
import { chargerReach } from './chargeArm.ts'

describe("Percy's pad charger reach", () => {
  it('rises straight up when Ginny is centred on the pad', () => {
    const reach = chargerReach({ x: 0, y: roverChargeArmTuning.portHeight, z: 0 })
    expect(reach.dir.x).toBeCloseTo(0)
    expect(reach.dir.y).toBeCloseTo(1)
    expect(reach.dir.z).toBeCloseTo(0)
    expect(reach.length).toBeCloseTo(roverChargeArmTuning.portHeight - roverChargeArmTuning.plugLength)
  })

  it('leans and telescopes when she lands off the pad centre', () => {
    const offset = 0.3
    const height = roverChargeArmTuning.portHeight
    const reach = chargerReach({ x: offset, y: height, z: 0 })
    const dist = Math.hypot(offset, height)
    expect(reach.dir.x).toBeCloseTo(offset / dist)
    expect(reach.dir.y).toBeCloseTo(height / dist)
    expect(reach.length).toBeCloseTo(dist - roverChargeArmTuning.plugLength)
    expect(reach.length).toBeGreaterThan(height)
  })

  it('still reaches a landing at the pad edge', () => {
    const edge = roverPadTuning.radius + roverPadTuning.edgeMargin
    const reach = chargerReach({ x: edge, y: roverChargeArmTuning.portHeight, z: 0 })
    expect(reach.length).toBeCloseTo(Math.hypot(edge, roverChargeArmTuning.portHeight) - roverChargeArmTuning.plugLength)
    expect(reach.dir.x).toBeGreaterThan(0.9)
  })
})
