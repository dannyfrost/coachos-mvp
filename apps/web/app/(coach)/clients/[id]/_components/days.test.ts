import { describe, expect, it } from 'vitest'
import { buildDays, sparkPoints, trendOf, LOG_LIMIT, type LogData, type MealEntryData } from './days'

const log = (log_date: string, weight: number | null = null, steps: number | null = null): LogData => ({
  id: log_date, log_date, weight, steps, meal_description: null, meal_photo_key: null, questions: null, weight_photo_key: null,
})
const meal = (log_date: string, meal_type: MealEntryData['meal_type'], slot: number | null = null): MealEntryData => ({
  id: `${log_date}-${meal_type}-${slot}`, log_date, meal_type, slot, description: 'x', photo_key: null,
})

describe('client file days', () => {
  it('merges logs and meals into one row per day, newest first', () => {
    const days = buildDays(
      [log('2026-12-08', 80)],
      [meal('2026-12-09', 'lunch'), meal('2026-12-08', 'snack', 2), meal('2026-12-08', 'snack'), meal('2026-12-08', 'breakfast')],
    )
    expect(days.map((d) => d.date)).toEqual(['2026-12-09', '2026-12-08'])
    expect(days[0].log).toBeNull()
    expect(days[1].breakfast).not.toBeNull()
    expect(days[1].dinner).toBeNull()
    expect(days[1].snacks.map((m) => m.slot)).toEqual([null, 2])
  })

  it('drops meal-only days older than a cut-off log list', () => {
    const logs = Array.from({ length: LOG_LIMIT }, (_, i) => log(`2026-11-${String(i + 1).padStart(2, '0')}`))
    expect(buildDays(logs, [meal('2026-10-20', 'lunch')])).toHaveLength(LOG_LIMIT)
  })

  it('summarises a trend and skips missing values', () => {
    const t = trendOf([log('2026-12-10', 79.4), log('2026-12-05'), log('2026-12-01', 82)], 'weight')!
    expect(t.latest).toBe(79.4)
    expect(t.change).toBeCloseTo(-2.6)
    expect(t.days).toBe(9)
    expect(trendOf([log('2026-12-01')], 'steps')).toBeNull()
    expect(sparkPoints([1, 2], 10, 10)).toBe('0,10 10,0')
    expect(sparkPoints([5], 10, 10)).toBe('0,5')
  })
})
