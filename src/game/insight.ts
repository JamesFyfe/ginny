/** The update when a mission pays: "Spherule patch complete. Insight +25." A rescue pays nothing: "Stuck on the Stair complete." */
export function completionText(title: string, insight: number): string {
  return insight > 0 ? `${title} complete. Insight +${insight}.` : `${title} complete.`
}
