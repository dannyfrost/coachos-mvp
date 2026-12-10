import { describe, expect, it } from 'vitest'
import { contentFile, contentMealBudget, contentToText, listPlans, parseMealBudget, shortDate } from './plans'

describe('plan content', () => {
  it('reads body, budget and file, and ignores malformed ones', () => {
    expect(contentToText({ body: 'a' })).toBe('a')
    expect(contentToText('b')).toBe('b')
    expect(contentToText(null)).toBe('')
    expect(contentMealBudget({ mealBudget: { cap: 1, breakfast: 2, lunch: 3, dinner: 4 } })).toBeNull()
    expect(contentFile({ file: { path: 'p' } })).toBeNull()
    expect(contentFile({ file: { path: 'p', filename: 'f.pdf' } })?.filename).toBe('f.pdf')
  })

  it('treats the meal budget as all or nothing', () => {
    expect(parseMealBudget(['', '', '', '', ''])).toEqual({ budget: null, error: null })
    expect(parseMealBudget(['1850', '', '', '', '']).error).toMatch(/all five/)
    expect(parseMealBudget(['1850', '450', '600', '600', '0']).error).toMatch(/positive/)
    expect(parseMealBudget(['1850', '450', '600', '600', '200']).budget?.snack).toBe(200)
  })

  it('filters and counts the list', () => {
    const plans = [
      { type: 'meal' as const, status: 'active' },
      { type: 'workout' as const, status: 'active' },
      { type: 'meal' as const, status: 'archived' },
    ]
    expect(listPlans(plans, 'meal', false).rows).toHaveLength(1)
    expect(listPlans(plans, 'all', false).counts).toEqual({ all: 2, meal: 1, workout: 1 })
    expect(listPlans(plans, 'meal', true).rows).toHaveLength(2)
  })

  it('adds the year only for another year', () => {
    const now = new Date(2026, 11, 10)
    expect(shortDate(new Date(2026, 11, 2).toISOString(), now)).toBe('2 Dec')
    expect(shortDate(new Date(2025, 11, 2).toISOString(), now)).toBe('2 Dec 2025')
  })
})
