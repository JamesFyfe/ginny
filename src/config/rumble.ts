/** How the gamepad shakes: the heavy motor and the light one, 0..1, and for how long, ms. */
export const rumbleTuning = {
  /** At full landing strength; softer landings shake less. */
  landing: { heavy: 0.55, light: 0.35, ms: 140 },
  crash: { heavy: 1, light: 0.8, ms: 420 },
  boost: { heavy: 0.3, light: 0.55, ms: 260 },
  /** Thrown by the dust devil. */
  thrown: { heavy: 0.9, light: 0.9, ms: 600 },
  /** The meteorite's thump, at its loudest. */
  impact: { heavy: 1, light: 0.4, ms: 500 },
  /** The shutter: a tick. */
  shutter: { heavy: 0, light: 0.3, ms: 45 },
} as const
