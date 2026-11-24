// Reconnect delay: 2 s, doubling, capped at 30 s. attempt starts at 0.
export function backoffDelayMs(attempt: number): number {
  return Math.min(2000 * 2 ** attempt, 30000);
}
