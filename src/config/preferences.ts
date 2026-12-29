/** Menu · Settings: what a player can change about looking around and feeling the flight, and where it starts. */
export const lookSpeedRange = { min: 0.3, max: 2, step: 0.1 } as const

export const defaultPreferences = {
  /** Times cameraTuning.lookSensitivity, for the mouse and the right stick. */
  lookSpeed: 1,
  /** Up and down swapped when looking around. */
  invertLook: false,
  /** The gamepad shakes with knocks, boosts and gusts. */
  vibration: true,
  /** The frame rate, bottom left. On from the start only in development. */
  frameRate: false,
} as const
