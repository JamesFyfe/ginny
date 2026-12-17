/**
 * Martian sol length and Jezero latitude for the in-game clock and sun, and how
 * fast the clock runs.
 */

export const timeTuning = {
  solSeconds: 88775.244,
  startSol: 1,
  startHour: 10,
  /**
   * Game seconds per real second while awake: a Mars minute is 3 s, daylight about
   * 38 real minutes. Flight and the rotors' power draw stay in real seconds; the
   * world (sun, Percy, charging, the radio, the lab) runs on this clock.
   */
  clockRate: 20,
  /** Jezero, radians. */
  latitude: (18.4 * Math.PI) / 180,
  /** Mild northern-hemisphere season, radians. Days a bit longer than nights. */
  declination: (10 * Math.PI) / 180,
} as const