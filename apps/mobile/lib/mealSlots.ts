/**
 * Pure helpers for the Meals tab's four plan slots
 * (breakfast / lunch / dinner / snack 1 + snack 2 => `snack` slot 1 and 2).
 * Plans carry no slot shape today, so the default shape is the plan shape.
 */
import type { MealType } from './mealBudget';

export type PlanSlot = { key: string; meal_type: MealType; slot: number; label: string };

export const slotKey = (meal_type: string, slot: number) => `${meal_type}:${slot}`;

export const DEFAULT_PLAN_SLOTS: PlanSlot[] = [
  { key: slotKey('breakfast', 1), meal_type: 'breakfast', slot: 1, label: 'Breakfast' },
  { key: slotKey('lunch', 1), meal_type: 'lunch', slot: 1, label: 'Lunch' },
  { key: slotKey('dinner', 1), meal_type: 'dinner', slot: 1, label: 'Dinner' },
  { key: slotKey('snack', 1), meal_type: 'snack', slot: 1, label: 'Snack 1' },
  { key: slotKey('snack', 2), meal_type: 'snack', slot: 2, label: 'Snack 2' },
];

type EntryRow = { meal_type: string; slot?: number | null; photo_key?: string | null };

/** A legacy row with no slot reads as slot 1. */
export const rowSlot = (row: { slot?: number | null }) => row.slot ?? 1;

/**
 * done = plan slots with a submitted photo; total = slots in the plan.
 * Slots are keyed by (meal_type, slot) so two snacks never collapse into one.
 */
export function completionCount(slots: PlanSlot[], rows: EntryRow[]) {
  const withPhoto = new Set(
    rows.filter((r) => !!r.photo_key).map((r) => slotKey(r.meal_type, rowSlot(r)))
  );
  return { done: slots.filter((s) => withPhoto.has(s.key)).length, total: slots.length };
}
