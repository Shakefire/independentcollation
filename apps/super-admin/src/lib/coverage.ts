/** One submitted unit out of a national directory rounds to 0%. Keep the count visible. */
export function formatCoverageLabel(percent: number, submitted: number): string {
  if (submitted > 0 && percent <= 0) return "<0.1%";
  return `${percent}%`;
}
