/**
 * Pure scheduling logic for local meal reminders.
 * Times are local "HH:MM" per slot key (see mealSlots.slotKey).
 */
import type { PlanSlot } from './mealSlots';

export const DEFAULT_REMINDER_TIMES: Record<string, string> = {
  'breakfast:1': '09:00',
  'lunch:1': '13:00',
  'dinner:1': '20:00',
  'snack:1': '11:00',
  'snack:2': '17:00',
};

export type Reminder = { slotId: string; fireAt: Date };

export const REMINDER_PREFIX = 'meal-reminder:';

/** Slot key behind a tapped notification id, or null if it is not a meal reminder. */
export const slotFromReminderId = (id: string | undefined) =>
  id?.startsWith(REMINDER_PREFIX) ? id.slice(REMINDER_PREFIX.length) : null;

/** Unlogged slots whose reminder time today is still in the future. */
export function planReminders(
  slots: PlanSlot[],
  loggedKeys: ReadonlySet<string>,
  now: Date,
  times: Record<string, string> = DEFAULT_REMINDER_TIMES
): Reminder[] {
  const out: Reminder[] = [];
  for (const s of slots) {
    const t = times[s.key];
    if (!t || loggedKeys.has(s.key)) continue;
    const [h, m] = t.split(':').map(Number);
    const fireAt = new Date(now);
    fireAt.setHours(h, m, 0, 0);
    if (fireAt.getTime() > now.getTime()) out.push({ slotId: s.key, fireAt });
  }
  return out;
}
