export type LogData = {
  id: string
  log_date: string
  steps: number | null
  weight: number | null
  meal_description: string | null
  meal_photo_key: string | null
  questions: string | null
  weight_photo_key: string | null
}

export type MealEntryData = {
  id: string
  log_date: string
  meal_type: 'breakfast' | 'lunch' | 'dinner' | 'snack'
  description: string | null
  photo_key: string | null
  slot: number | null
}

export type DayRow = {
  date: string
  log: LogData | null
  breakfast: MealEntryData | null
  lunch: MealEntryData | null
  dinner: MealEntryData | null
  snacks: MealEntryData[]
}

export const LOG_LIMIT = 30

/** One row per day that has a log or a meal, newest first. */
export function buildDays(logs: LogData[], meals: MealEntryData[]): DayRow[] {
  // When the log query was cut off, older meal-only days would wrongly look like "no weight or steps".
  const floor = logs.length >= LOG_LIMIT ? logs.reduce((min, l) => (l.log_date < min ? l.log_date : min), logs[0].log_date) : ''
  const dates = new Set([...logs.map((l) => l.log_date), ...meals.map((m) => m.log_date).filter((d) => d >= floor)])
  return Array.from(dates)
    .sort((a, b) => b.localeCompare(a))
    .map((date) => {
      const day = meals.filter((m) => m.log_date === date)
      const one = (type: MealEntryData['meal_type']) => day.find((m) => m.meal_type === type) ?? null
      return {
        date,
        log: logs.find((l) => l.log_date === date) ?? null,
        breakfast: one('breakfast'),
        lunch: one('lunch'),
        dinner: one('dinner'),
        // legacy snack rows have slot null -> Snack 1
        snacks: day.filter((m) => m.meal_type === 'snack').sort((a, b) => (a.slot ?? 1) - (b.slot ?? 1)),
      }
    })
}

export type Trend = {
  values: number[]
  latest: number
  latestDate: string
  change: number
  days: number
  average: number
}

/** Oldest-to-newest summary of one numeric log field; null when no log has it. */
export function trendOf(logs: LogData[], key: 'weight' | 'steps'): Trend | null {
  const points = logs.filter((l) => l[key] !== null).sort((a, b) => a.log_date.localeCompare(b.log_date))
  if (points.length === 0) return null
  const values = points.map((l) => l[key] as number)
  const first = points[0]
  const last = points[points.length - 1]
  return {
    values,
    latest: values[values.length - 1],
    latestDate: last.log_date,
    change: values[values.length - 1] - values[0],
    days: Math.round((Date.parse(last.log_date) - Date.parse(first.log_date)) / 86400000),
    average: Math.round(values.reduce((sum, v) => sum + v, 0) / values.length),
  }
}

export function sparkPoints(values: number[], width = 130, height = 30): string {
  const lo = Math.min(...values)
  const span = Math.max(...values) - lo
  return values
    .map((v, i) => {
      const x = (i / (values.length - 1 || 1)) * width
      const y = span === 0 ? height / 2 : height - ((v - lo) / span) * height
      return `${+x.toFixed(1)},${+y.toFixed(1)}`
    })
    .join(' ')
}
