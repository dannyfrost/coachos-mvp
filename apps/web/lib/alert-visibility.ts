// Checked (non-pending) alerts leave the lists this long after being checked. Rows are only
// hidden, never deleted: history stays and the cron's unique key keeps them from being recreated.
export const CHECKED_VISIBLE_DAYS = 7

export function isAlertVisible(
  e: { action_taken: string; resolved_at: string | null; checked_at?: string | null; cleared_at?: string | null },
  now: number = Date.now()
): boolean {
  if (e.action_taken === 'pending') return true
  if (e.cleared_at) return false
  // resolved_at covers a database without migration 032. No timestamp at all: keep showing.
  const checkedAt = e.checked_at ?? e.resolved_at
  if (!checkedAt) return true
  return now - Date.parse(checkedAt) < CHECKED_VISIBLE_DAYS * 86_400_000
}
