/** The rover workshop's offers (src/game/upgrades.ts, docs/upgrades.md). */
export const workshopTuning = {
  /**
   * A tool a mission needs goes on offer this many missions ahead of it, so the player
   * sees it coming and the workshop can keep its price back.
   */
  toolMissionsAhead: 3,
  /** The next upgrade shows beside the mission once this one is complete: the first patch is home. */
  goalFrom: 'basalt-sand',
  /** What one unit of a missing material counts for beside Insight, choosing which upgrade is nearest. */
  goalUnitEffort: 8,
  /** The goal's patch shows a small pointer in the world within this distance, m. */
  goalMarkerMetres: 300,
} as const
