import { describe, expect, it } from 'vitest'
import { CHECKED_VISIBLE_DAYS, isAlertVisible } from './alert-visibility'

const now = Date.parse('2026-12-03T12:00:00Z')
const ago = (days: number) => new Date(now - days * 86_400_000).toISOString()
const row = (action_taken: string, extra = {}) => ({ action_taken, resolved_at: null, ...extra })

describe('isAlertVisible', () => {
  it('never hides unchecked alerts', () => {
    expect(isAlertVisible(row('pending', { checked_at: ago(90), cleared_at: ago(1) }), now)).toBe(true)
  })
  it('hides checked alerts once the window has passed', () => {
    for (const action of ['message_sent', 'escalated_to_coach', 'resolved']) {
      expect(isAlertVisible(row(action, { checked_at: ago(CHECKED_VISIBLE_DAYS - 0.1) }), now)).toBe(true)
      expect(isAlertVisible(row(action, { checked_at: ago(CHECKED_VISIBLE_DAYS) }), now)).toBe(false)
    }
  })
  it('hides cleared alerts immediately', () => {
    expect(isAlertVisible(row('resolved', { checked_at: ago(0), cleared_at: ago(0) }), now)).toBe(false)
  })
  it('without migration 032 uses resolved_at, and keeps rows that have no timestamp', () => {
    expect(isAlertVisible(row('resolved', { resolved_at: ago(8) }), now)).toBe(false)
    expect(isAlertVisible(row('message_sent'), now)).toBe(true)
  })
})
