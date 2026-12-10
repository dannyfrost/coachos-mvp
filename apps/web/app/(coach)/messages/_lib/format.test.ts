import { describe, expect, it } from 'vitest'
import { clock, dayLabel, listTime, preview, withDays } from './format'

const now = new Date(2026, 11, 10, 12, 0)
const at = (day: number, hour = 9, year = 2026) => new Date(year, 11, day, hour).toISOString()

describe('message formatting', () => {
  it('labels days', () => {
    expect(dayLabel(at(10), now)).toBe('Today')
    expect(dayLabel(at(9, 23), now)).toBe('Yesterday')
    expect(dayLabel(at(6), now)).toBe('6 Dec')
    expect(dayLabel(at(6, 9, 2025), now)).toBe('6 Dec 2025')
  })

  it('shows the time today and the date before', () => {
    expect(listTime(at(10), now)).toBe(clock(at(10)))
    expect(listTime(at(6), now)).toBe('6 Dec')
    expect(listTime(null, now)).toBe('')
  })

  it('marks only the first message of a day', () => {
    const days = withDays([{ created_at: at(9) }, { created_at: at(9, 10) }, { created_at: at(10) }], now)
    expect(days.map(d => d.day)).toEqual(['Yesterday', null, 'Today'])
  })

  it('names photo and empty conversations', () => {
    expect(preview('', at(10))).toBe('Photo')
    expect(preview(null, null)).toBe('No messages yet')
    expect(preview('hi', at(10))).toBe('hi')
  })
})
