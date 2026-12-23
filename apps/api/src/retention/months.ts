/** The same moment that many months earlier. */
export function monthsBefore(now: Date, months: number): Date {
  const result = new Date(now);
  result.setUTCMonth(result.getUTCMonth() - months);
  return result;
}
