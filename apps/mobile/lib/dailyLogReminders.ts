/** Pure scheduling logic for the local daily log reminder. */

export const DAILY_LOG_PREFIX = 'daily-log-reminder:';
export const DAILY_LOG_HOUR = 20;
const DAYS_AHEAD = 7;

/** One fixed identifier per day offset (0 = today), so re-scheduling replaces and never stacks. */
export const DAILY_LOG_IDS = Array.from({ length: DAYS_AHEAD + 1 }, (_, i) => `${DAILY_LOG_PREFIX}${i}`);

export const isDailyLogReminderId = (id: string | undefined) => !!id?.startsWith(DAILY_LOG_PREFIX);

/**
 * Weight or questions only: steps auto-sync creates today's row on its own,
 * so neither the row nor its steps prove the client submitted anything.
 */
export const isDailyLogSubmitted = (row: { weight: number | null; questions: string | null } | null) =>
  !!row && (row.weight !== null || !!row.questions?.trim());

/** 20:00 local today (unless submitted or already past) plus the next 7 days. */
export function planDailyLogReminders(submittedToday: boolean, now: Date): { id: string; fireAt: Date }[] {
  return DAILY_LOG_IDS.flatMap((id, offset) => {
    const fireAt = new Date(now);
    fireAt.setDate(fireAt.getDate() + offset);
    fireAt.setHours(DAILY_LOG_HOUR, 0, 0, 0);
    if (offset === 0 && submittedToday) return [];
    return fireAt.getTime() > now.getTime() ? [{ id, fireAt }] : [];
  });
}
