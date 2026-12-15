/**
 * Mouse-down on a HUD button would move focus to it, and Space would then press the button
 * instead of powering the rotor. Cancelling the default keeps focus where it was.
 */
export function keepFlightKeys(event: { preventDefault(): void }) {
  event.preventDefault()
}
