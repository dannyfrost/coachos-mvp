/**
 * Pure helpers for the Meals tab's four plan slots
 * (Meal 1 = lunch/1, Meal 2 = dinner/1, Snack 1 = snack/1, Snack 2 = snack/2; no breakfast).
 * Plans carry no slot shape today, so the default shape is the plan shape.
 */
import type { MealType } from './mealBudget';

export type PlanSlot = { key: string; meal_type: MealType; slot: number; label: string };

export const slotKey = (meal_type: string, slot: number) => `${meal_type}:${slot}`;

export const DEFAULT_PLAN_SLOTS: PlanSlot[] = [
  { key: slotKey('lunch', 1), meal_type: 'lunch', slot: 1, label: 'Meal 1' },
  { key: slotKey('dinner', 1), meal_type: 'dinner', slot: 1, label: 'Meal 2' },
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

const MEAL_TYPES: readonly string[] = ['breakfast', 'lunch', 'dinner', 'snack'];

/**
 * Validated per-client slots from `plans.content.mealSlots`, or null when
 * missing/empty/all-invalid (caller falls back to DEFAULT_PLAN_SLOTS).
 * Invalid items are dropped; (meal_type, slot) duplicates keep the first.
 */
export function parsePlanSlots(content: unknown): PlanSlot[] | null {
  const raw = (content as { mealSlots?: unknown } | null | undefined)?.mealSlots;
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: PlanSlot[] = [];
  for (const it of raw) {
    const { meal_type, slot, label } = (it ?? {}) as Record<string, unknown>;
    if (typeof meal_type !== 'string' || !MEAL_TYPES.includes(meal_type)) continue;
    if (typeof slot !== 'number' || !Number.isInteger(slot) || slot < 1) continue;
    if (typeof label !== 'string' || !label.trim()) continue;
    const key = slotKey(meal_type, slot);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ key, meal_type: meal_type as MealType, slot, label });
  }
  return out.length ? out : null;
}
