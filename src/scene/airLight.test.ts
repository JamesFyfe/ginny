import { Color } from 'three'
import { describe, expect, it } from 'vitest'
import { timeTuning } from '../config/time.ts'
import { skyAt } from '../game/time.ts'
import { skyOnDust } from './airLight.ts'

const at = (hour: number) => skyOnDust(skyAt((hour / 24) * timeTuning.solSeconds, timeTuning), new Color())

describe('light on dust in the air', () => {
  it('is full at noon, warm at sunset and nearly gone at night', () => {
    expect(at(12).toArray()).toEqual([1, 1, 1])
    const sunset = at(18)
    expect(sunset.r).toBeLessThan(0.6)
    expect(sunset.r).toBeGreaterThan(sunset.b * 2)
    for (const channel of at(0).toArray()) expect(channel).toBeLessThan(0.05)
  })
})
