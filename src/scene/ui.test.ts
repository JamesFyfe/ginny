import { expect, it, vi } from 'vitest'
import { keepFlightKeys } from './ui.ts'

/** A mouse-down on an element matching `kind`. */
function press(kind: string) {
  const preventDefault = vi.fn()
  keepFlightKeys({ preventDefault, target: { closest: (selector: string) => (selector.split(', ').includes(kind) ? {} : null) } })
  return preventDefault
}

it('keeps focus off buttons, but lets a slider in the same window be dragged', () => {
  expect(press('button')).toHaveBeenCalled()
  expect(press('input')).not.toHaveBeenCalled()
})
