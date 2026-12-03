/** Coach-side editing of `plans.content.dayMenus`. The mobile reader is apps/mobile/lib/dayMenus.ts. */

// shortcut: the four default slots only; follow content.mealSlots once something writes it.
export const MENU_SLOTS = [
  { key: 'snack:1', label: 'Snack 1' },
  { key: 'lunch:1', label: 'Meal 1' },
  { key: 'dinner:1', label: 'Meal 2' },
  { key: 'snack:2', label: 'Snack 2' },
] as const

export type PlanFile = { path: string; filename: string; content_type: string; size: number }
export type DayMenu = { name: string; slots: Record<string, string[]>; file?: PlanFile }
/** `source` is a picked file still to be uploaded on save; `unclear` lists what the reader was unsure of. */
export type DayDraft = { name: string; slots: Record<string, string>; file?: PlanFile; source?: File; unclear?: string[] }
export type ReadDay = { slots: Record<string, string[]>; unclear: string[] }

export function toDrafts(content: unknown): DayDraft[] {
  const raw = (content as { dayMenus?: unknown } | null | undefined)?.dayMenus
  if (!Array.isArray(raw)) return []
  return (raw as Partial<DayMenu>[]).map(d => ({
    name: String(d?.name ?? ''),
    slots: Object.fromEntries(Object.entries(d?.slots ?? {}).map(([k, v]) => [k, Array.isArray(v) ? v.join('\n') : ''])),
    ...(d?.file ? { file: d.file } : {}),
  }))
}

/** One food per line; "+" also separates, matching how the plans are written. */
export const splitFoods = (text: string) =>
  text.split(/[\n+]/).map(s => s.replace(/^\s*[-•]\s*/, '').trim()).filter(Boolean)

/** Days with no food are dropped. Names must be unique because the app picks a menu by name. */
export function fromDrafts(drafts: DayDraft[]): { menus: DayMenu[]; error: string | null } {
  const menus: DayMenu[] = []
  for (const d of drafts) {
    const slots: Record<string, string[]> = {}
    for (const [key, text] of Object.entries(d.slots)) {
      const foods = splitFoods(text)
      if (foods.length) slots[key] = foods
    }
    if (!Object.keys(slots).length) continue
    const name = d.name.trim()
    if (!name) return { menus: [], error: 'Give every day menu a name.' }
    if (menus.some(m => m.name === name)) return { menus: [], error: `Two day menus are named "${name}".` }
    menus.push({ name, slots, ...(d.file ? { file: d.file } : {}) })
  }
  return { menus, error: null }
}

/** First unused "Day N". */
export function nextDayName(drafts: DayDraft[]): string {
  let n = drafts.length + 1
  while (drafts.some(d => d.name.trim() === `Day ${n}`)) n++
  return `Day ${n}`
}

/** Appends the days read from one file, keeping the file so the client sees the original. */
export function addReadDays(drafts: DayDraft[], read: ReadDay[], source: File): DayDraft[] {
  return read.reduce<DayDraft[]>(
    (all, d) => [
      ...all,
      {
        name: nextDayName(all),
        slots: Object.fromEntries(Object.entries(d.slots).map(([k, v]) => [k, v.join('\n')])),
        source,
        unclear: d.unclear,
      },
    ],
    drafts,
  )
}
