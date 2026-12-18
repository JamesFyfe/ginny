/** The update when a mission pays: "Spherule patch complete. Insight +25." */
export function completionText(title: string, insight: number): string {
  return `${title} complete. Insight +${insight}.`
}
