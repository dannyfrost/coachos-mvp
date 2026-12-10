/** Pure reading of `plans.content` and of the plan list. */
import type { PlanFile } from '../../../../lib/dayMenus'

export type MealBudget = { cap: number; breakfast: number; lunch: number; dinner: number; snack: number }

/** Existing content keys, so saving one part of a plan never drops the others. */
export function contentObject(content: unknown): Record<string, unknown> {
  return content != null && typeof content === 'object' ? (content as Record<string, unknown>) : {}
}

export function contentToText(content: unknown): string {
  if (content == null) return ''
  if (typeof content === 'object' && 'body' in (content as Record<string, unknown>)) {
    const body = (content as Record<string, unknown>).body
    return typeof body === 'string' ? body : ''
  }
  return typeof content === 'string' ? content : ''
}

export function contentMealBudget(content: unknown): MealBudget | null {
  const mb = contentObject(content).mealBudget
  if (mb == null || typeof mb !== 'object') return null
  const m = mb as Record<string, unknown>
  const nums = [m.cap, m.breakfast, m.lunch, m.dinner, m.snack]
  if (!nums.every(n => typeof n === 'number' && Number.isFinite(n))) return null
  const [cap, breakfast, lunch, dinner, snack] = nums as number[]
  return { cap, breakfast, lunch, dinner, snack }
}

export function contentFile(content: unknown): PlanFile | null {
  const file = contentObject(content).file
  if (file == null || typeof file !== 'object') return null
  const f = file as Record<string, unknown>
  if (typeof f.path !== 'string' || typeof f.filename !== 'string') return null
  return { path: f.path, filename: f.filename, content_type: String(f.content_type ?? ''), size: Number(f.size ?? 0) }
}

/**
 * Form fields in the order cap, breakfast, lunch, dinner, snack. All or nothing:
 * all blank means no budget (the client app uses its default).
 */
export function parseMealBudget(raw: string[]): { budget: MealBudget | null; error: string | null } {
  if (raw.every(v => v.trim() === '')) return { budget: null, error: null }
  if (raw.some(v => v.trim() === '')) {
    return { budget: null, error: 'Fill in all five meal-budget fields, or leave them all blank to use the default.' }
  }
  const nums = raw.map(Number)
  if (nums.some(n => !Number.isFinite(n) || n <= 0)) return { budget: null, error: 'Meal-budget values must be positive numbers.' }
  const [cap, breakfast, lunch, dinner, snack] = nums
  return { budget: { cap, breakfast, lunch, dinner, snack }, error: null }
}

/** Rows for the chosen tab, and the tab counts (which follow the archived toggle). */
export function listPlans<P extends { type: 'meal' | 'workout'; status: string }>(
  plans: P[],
  type: 'all' | 'meal' | 'workout',
  showArchived: boolean,
) {
  const shown = plans.filter(p => showArchived || p.status !== 'archived')
  const meal = shown.filter(p => p.type === 'meal')
  const workout = shown.filter(p => p.type === 'workout')
  return {
    rows: type === 'all' ? shown : type === 'meal' ? meal : workout,
    counts: { all: shown.length, meal: meal.length, workout: workout.length },
  }
}

/** "2 Dec", with the year only when it is not the current one. */
export function shortDate(iso: string, now = new Date()): string {
  const d = new Date(iso)
  return d.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(d.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  })
}
