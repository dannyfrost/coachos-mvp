/** Turns the text read from a diet plan ("Snack : … + …", "Meal : …") into day menus. */
import type { ReadDay } from './dayMenus'

const MARKER = /(snack|collation|meal|repas|lunch|dinner|d[ée]jeuner|d[iî]ner)\s*:/gi
const SLOT_KEYS = { snack: ['snack:1', 'snack:2'], meal: ['lunch:1', 'dinner:1'] }

/** The text reader often sees the "g" of an amount as "6": "1506 yaourt" is 150g. */
export const fixGrams = (text: string) => text.replace(/\b(\d+[05])6(?=\s)/g, '$1g')

/** One food per entry. A new line starts a new food only when it opens with an amount. */
function foods(segment: string, scanned: boolean): string[] {
  let joined = ''
  for (const raw of segment.split('\n')) {
    let line = raw.replace(/^[^\p{L}\p{N}+]+/u, '').trim()
    if (!/[\p{L}\p{N}]/u.test(line)) continue
    if (line === line.toUpperCase()) line = line.toLowerCase()
    if (scanned) line = fixGrams(line) // after the case check, which the added "g" would defeat
    const newFood = /^\d/.test(line) && !/(^|\s)(ou|où|or)$/i.test(joined)
    joined = joined ? `${joined}${newFood ? ' + ' : ' '}${line}` : line
  }
  return joined
    .split('+')
    .map(f => f.replace(/(^|\s)où(?=\s|$)/gi, '$1ou').replace(/\s+/g, ' ').replace(/[\s\-–—.,;:|]+$/, '').trim())
    .filter(f => /[\p{L}\p{N}]/u.test(f))
}

/** `scanned` marks text read from a picture, which needs the amount repair. */
export function parseMenuText(text: string, scanned = false): ReadDay[] {
  const parts = text.split(MARKER) // [before, marker, segment, marker, segment, …]
  const days: Record<string, string[]>[] = []
  const used = { snack: 0, meal: 0 }
  for (let i = 1; i < parts.length; i += 2) {
    const kind = /snack|collation/i.test(parts[i]) ? 'snack' : 'meal'
    const list = foods(parts[i + 1] ?? '', scanned)
    if (!list.length) continue
    // A third meal or snack means the next day has started.
    if (!days.length || used[kind] === 2) {
      days.push({})
      used.snack = used.meal = 0
    }
    days[days.length - 1][SLOT_KEYS[kind][used[kind]++]] = list
  }
  return days.map(slots => {
    const unclear: string[] = []
    const found = Object.keys(slots).length
    if (found < 4) unclear.push(`only ${found} of 4 meals and snacks found`)
    for (const f of Object.values(slots).flat()) if (/\d{4,}/.test(f)) unclear.push(`amount in "${f}"`)
    return { slots, unclear }
  })
}
