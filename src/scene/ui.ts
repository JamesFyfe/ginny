/**
 * Mouse-down on a HUD button would move focus to it, and Space would then press the button
 * instead of powering the rotor. Cancelling the default keeps focus where it was. Windows
 * put this on their backdrop too, so it lets inputs through: a slider whose mouse-down is
 * cancelled cannot be dragged.
 */
export function keepFlightKeys(event: { preventDefault(): void; target?: unknown }) {
  const target = event.target as { closest?: (selector: string) => unknown } | null | undefined
  if (target?.closest?.('input, select, textarea')) return
  event.preventDefault()
}
