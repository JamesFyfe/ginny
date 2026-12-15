/** Insight granted when the rover finishes receiving a file. */
export type InsightAward = {
  base: number
  bonus: number
  total: number
}

export function insightOnDelivery(input: {
  base: number
  bonus: number
  /** Sol number when the rover finishes receiving the file. 1-based. */
  deliveredSol: number
  /** Bonus is paid when deliveredSol <= targetSol. */
  targetSol: number
}): InsightAward {
  const base = input.base
  const bonus = input.deliveredSol <= input.targetSol ? input.bonus : 0
  return {
    base,
    bonus,
    total: base + bonus,
  }
}