/** The rover workshop's offers (src/game/upgrades.ts, docs/upgrades.md). */
export const workshopTuning = {
  /**
   * The workshop keeps back the price and materials of a tool a mission this many ahead
   * needs, even before the tool is on offer.
   */
  toolMissionsAhead: 3,
  /** The next upgrade shows beside the mission once this one is complete: the first patch is home. */
  goalFrom: 'basalt-sand',
  /** What one unit of a missing material counts for beside Insight, choosing which upgrade is nearest. */
  goalUnitEffort: 8,
  /** The goal's patch shows a small pointer in the world within this distance, m. */
  goalMarkerMetres: 300,
} as const
