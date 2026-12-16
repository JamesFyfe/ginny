/**
 * Night and cold (docs/missions.md "Night and cold"). Parked at night, the
 * battery spends a little on heating, like the real Ingenuity; more on the
 * volcano ledges, halved by the Battery heater. Never a failure: an empty pack
 * just means a late, slow morning.
 *
 * Contract stub (Phase A): no drain yet. The night/cold workstream fills it in,
 * with its numbers in src/config/power.ts.
 */

/** Where Ginny is, for how cold it is. Null when unknown (counts as the lake floor). */
export type ColdPlace = { x: number; z: number } | null

/**
 * Watts drawn for battery heating at `absSeconds`, for a craft with `owned`
 * upgrades at `at`. Zero by day.
 */
export function heatingWatts(owned: readonly string[], absSeconds: number, at: ColdPlace): number {
  void owned
  void absSeconds
  void at
  return 0
}
