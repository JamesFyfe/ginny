import { describe, expect, it } from 'vitest'
import { insightOnDelivery } from './insight.ts'

describe('insightOnDelivery', () => {
  const base = 10
  const bonus = 5
  const targetSol = 2

  it('pays base and bonus when delivered on or before target sol', () => {
    expect(insightOnDelivery({ base, bonus, deliveredSol: 1, targetSol })).toEqual({
      base: 10,
      bonus: 5,
      total: 15,
    })
    expect(insightOnDelivery({ base, bonus, deliveredSol: 2, targetSol })).toEqual({
      base: 10,
      bonus: 5,
      total: 15,
    })
  })

  it('pays only base after target sol', () => {
    expect(insightOnDelivery({ base, bonus, deliveredSol: 3, targetSol })).toEqual({
      base: 10,
      bonus: 0,
      total: 10,
    })
  })
})