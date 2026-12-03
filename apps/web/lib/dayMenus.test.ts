import { describe, expect, it } from 'vitest'
import { addReadDays, fromDrafts, nextDayName, toDrafts } from './dayMenus'

describe('dayMenus', () => {
  it('splits lines and "+", then round-trips', () => {
    const { menus, error } = fromDrafts([{ name: ' Day 1 ', slots: { 'lunch:1': 'Salade + Tomate\n- 50g pain\n', 'snack:1': ' ' } }])
    expect(error).toBeNull()
    expect(menus).toEqual([{ name: 'Day 1', slots: { 'lunch:1': ['Salade', 'Tomate', '50g pain'] } }])
    expect(toDrafts({ dayMenus: menus })[0].slots['lunch:1']).toBe('Salade\nTomate\n50g pain')
  })

  it('appends read days with their source and keeps a stored file through a round trip', () => {
    const source = {} as File
    const days = addReadDays([{ name: 'Day 1', slots: {} }], [{ slots: { 'lunch:1': ['riz', '3 oeufs'] }, unclear: [] }], source)
    expect(days[1]).toMatchObject({ name: 'Day 2', slots: { 'lunch:1': 'riz\n3 oeufs' }, source })
    const file = { path: 'c/plans/p/a.jpg', filename: 'a.jpg', content_type: 'image/jpeg', size: 1 }
    expect(toDrafts({ dayMenus: fromDrafts([{ ...days[1], file }]).menus })[0].file).toEqual(file)
  })

  it('drops empty days and rejects missing or duplicate names', () => {
    const day = (name: string, text = 'riz') => ({ name, slots: { 'lunch:1': text } })
    expect(fromDrafts([day('A', '')]).menus).toEqual([])
    expect(fromDrafts([day('')]).error).toMatch(/name/)
    expect(fromDrafts([day('A'), day('A')]).error).toMatch(/Two/)
    expect(nextDayName([day('Day 2')])).toBe('Day 3')
  })
})
