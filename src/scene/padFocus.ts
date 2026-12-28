/** Which control a direction on the gamepad moves to in a window: the nearest one that way, on screen. */
export type Direction = 'up' | 'down' | 'left' | 'right'
export type Box = { left: number; top: number; right: number; bottom: number }

/** Being out of line counts this many times as much as being further on. */
const sideways = 3

/** Index of the box to move to from `from`, or -1 with nothing that way. */
export function nextInDirection(from: Box, boxes: readonly Box[], direction: Direction): number {
  let best = -1
  let least = Infinity
  boxes.forEach((box, index) => {
    const upright = direction === 'up' || direction === 'down'
    const ahead =
      direction === 'down' ? middle(box.top, box.bottom) - middle(from.top, from.bottom)
      : direction === 'up' ? middle(from.top, from.bottom) - middle(box.top, box.bottom)
      : direction === 'right' ? middle(box.left, box.right) - middle(from.left, from.right)
      : middle(from.left, from.right) - middle(box.left, box.right)
    if (ahead <= 1) return
    const aside = upright ? gap(from.left, from.right, box.left, box.right) : gap(from.top, from.bottom, box.top, box.bottom)
    // Left and right stay on their row; up and down may cross to another column.
    if (!upright && aside > 0) return
    const cost = ahead + aside * sideways
    if (cost < least) {
      least = cost
      best = index
    }
  })
  return best
}

function middle(a: number, b: number): number {
  return (a + b) / 2
}

/** Space between two spans, 0 where they overlap. */
function gap(aStart: number, aEnd: number, bStart: number, bEnd: number): number {
  return Math.max(0, bStart - aEnd, aStart - bEnd)
}
