import { describe, expect, it } from 'vitest'
import { pickedIndex } from './pick.ts'

describe('the picked row of a list', () => {
  it('starts on the first and follows its row when the order changes', () => {
    expect(pickedIndex(['a', 'b'], { id: '', index: 0 })).toBe(0)
    expect(pickedIndex(['c', 'a', 'b'], { id: 'b', index: 1 })).toBe(2)
  })

  it('goes to the row that took its place when it has gone', () => {
    expect(pickedIndex(['a', 'c'], { id: 'b', index: 1 })).toBe(1)
    expect(pickedIndex(['a'], { id: 'b', index: 1 })).toBe(0)
    expect(pickedIndex([], { id: 'b', index: 1 })).toBe(-1)
  })
})
