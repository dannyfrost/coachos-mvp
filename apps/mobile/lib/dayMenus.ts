/** Menu of the day from `plans.content.dayMenus`: named days, one food per line per slot key. */
import type { PlanSlot } from './mealSlots';

export type DayFile = { path: string; content_type?: string };
export type DayMenu = { name: string; slots: Record<string, string[]>; file?: DayFile };

export function parseDayMenus(content: unknown): DayMenu[] {
  const raw = (content as { dayMenus?: unknown } | null | undefined)?.dayMenus;
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((d) => {
    const { name, slots, file } = (d ?? {}) as { name?: unknown; slots?: unknown; file?: DayFile };
    if (typeof name !== 'string' || !name.trim() || typeof slots !== 'object' || !slots) return [];
    const clean: Record<string, string[]> = {};
    for (const [key, lines] of Object.entries(slots)) {
      if (!Array.isArray(lines)) continue;
      const kept = lines.filter((l): l is string => typeof l === 'string' && !!l.trim()).map((l) => l.trim());
      if (kept.length) clean[key] = kept;
    }
    return Object.keys(clean).length ? [{ name: name.trim(), slots: clean, ...(typeof file?.path === 'string' ? { file } : {}) }] : [];
  });
}

/** Auto mode: the menus rotate by calendar day. `day` is YYYY-MM-DD. */
export const autoIndex = (day: string, count: number) => Math.floor(Date.parse(day) / 86_400_000) % count;

/** A random menu other than the current one. */
export const shuffleIndex = (current: number, count: number, random = Math.random()) =>
  count < 2 ? 0 : (current + 1 + Math.floor(random * (count - 1))) % count;

/** "150g yaourt" -> quantity "150 g" and food "Yaourt". Lines without a leading amount keep an empty quantity. */
export function splitLine(line: string) {
  const m = line.match(/^(\d+(?:[.,]\d+)?)\s*(g|ml)?\s+(.+)$/i);
  const food = m ? m[3] : line;
  return { qty: m ? (m[2] ? `${m[1]} ${m[2].toLowerCase()}` : `× ${m[1]}`) : '', food: food[0].toUpperCase() + food.slice(1) };
}

const ORDER = ['breakfast:1', 'snack:1', 'lunch:1', 'dinner:1', 'snack:2'];
/** Eating order of the coach's menus: snack, meal, meal, snack. */
export const slotsInMenuOrder = (slots: PlanSlot[]) => {
  const rank = (k: string) => (ORDER.indexOf(k) + 1 || ORDER.length + 1);
  return [...slots].sort((a, b) => rank(a.key) - rank(b.key));
};
