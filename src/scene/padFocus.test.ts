import { describe, expect, it } from 'vitest'
import { nextInDirection, type Box } from './padFocus.ts'

const box = (left: number, top: number, width = 100, height = 30): Box => ({ left, top, right: left + width, bottom: top + height })

describe('moving between controls with a gamepad', () => {
  // Two columns: a tall list on the left, buttons on the right.
  const boxes = [box(0, 0), box(0, 40), box(0, 80), box(200, 40), box(200, 200)]

  it('goes to the next one in line', () => {
    expect(nextInDirection(boxes[0], boxes, 'down')).toBe(1)
    expect(nextInDirection(boxes[2], boxes, 'up')).toBe(1)
    expect(nextInDirection(boxes[1], boxes, 'right')).toBe(3)
    expect(nextInDirection(boxes[3], boxes, 'left')).toBe(1)
  })

  it('stays on the row going sideways, and says so when there is nothing that way', () => {
    expect(nextInDirection(boxes[4], boxes, 'left')).toBe(-1)
    expect(nextInDirection(boxes[0], boxes, 'up')).toBe(-1)
  })

  it('crosses to another column when its own ends', () => {
    expect(nextInDirection(boxes[2], boxes, 'down')).toBe(4)
  })
})
