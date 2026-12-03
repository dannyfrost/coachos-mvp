import { describe, expect, it } from 'vitest'
import { fixGrams, parseMenuText } from './ocrMenu'

describe('ocrMenu', () => {
  it('splits a day into four slots and joins wrapped lines', () => {
    const text = `TITLE
SNACK : 1506 RIZ +
1 KIWI OÙ FIGUE
MEAL : 2 NAVET + 2 RADIS OU
1 PANAIS + 1006 TOFU
MEAL :MEAL: 250G MIXTE ENTRE CHOU
ET CELERI
506 SEMOULE-+
SNACK : 406 DATTES`
    expect(parseMenuText(text, true)).toEqual([
      {
        slots: {
          'snack:1': ['150g riz', '1 kiwi ou figue'],
          'lunch:1': ['2 navet', '2 radis ou 1 panais', '100g tofu'],
          'dinner:1': ['250g mixte entre chou et celeri', '50g semoule'],
          'snack:2': ['40g dattes'],
        },
        unclear: [],
      },
    ])
  })

  it('starts a new day after a full one and flags missing slots', () => {
    const days = parseMenuText('Snack: a1\nMeal: b1\nMeal: c1\nSnack: d1\nSnack: e1\nMeal: f1')
    expect(days).toHaveLength(2)
    expect(days[1].unclear[0]).toMatch(/2 of 4/)
    expect(parseMenuText('no menu here')).toEqual([])
  })

  it('leaves real numbers alone', () => {
    expect(fixGrams('56 mais 120 riz 1006 x')).toBe('56 mais 120 riz 100g x')
  })
})
