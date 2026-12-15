/**
 * Martian sol length and Jezero latitude for the in-game clock and sun.
 */

export const timeTuning = {
  solSeconds: 88775.244,
  startSol: 1,
  startHour: 10,
  /** Jezero, radians. */
  latitude: (18.4 * Math.PI) / 180,
  /** Mild northern-hemisphere season, radians. Days a bit longer than nights. */
  declination: (10 * Math.PI) / 180,
} as const