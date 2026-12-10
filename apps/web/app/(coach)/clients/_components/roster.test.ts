import { describe, expect, it } from 'vitest'
import { buildRoster, lastLogLabel, sortRows, subLabel } from './roster'

const now = new Date('2026-12-10T12:00:00Z')
const client = (id: string, name: string) => ({
  id,
  onboarding_completed: true,
  created_at: '2026-11-01T00:00:00Z',
  platform_users: { full_name: name, email: `${id}@example.com`, status: 'active' as const },
})

describe('roster', () => {
  const rows = buildRoster(
    [client('a', 'Zed'), client('b', 'Amy')],
    [
      { client_id: 'a', status: 'expired', start_date: '2026-09-01', end_date: '2026-10-01' },
      { client_id: 'a', status: 'active', start_date: '2026-11-01', end_date: '2026-12-14' },
    ],
    [{ client_id: 'a', status: 'red', last_log_at: '2026-12-07T23:00:00Z', computed_at: '2026-12-10T00:00:00Z' }],
    [{ client_id: 'a', platform_users: { full_name: 'Rym' } }],
    now,
  )

  it('picks the newest subscription and flags expiry within 7 days', () => {
    expect(rows[0].subscription?.end_date).toBe('2026-12-14')
    expect(rows[0].expiringSoon).toBe(true)
    expect(subLabel(rows[0], now)).toBe('Expiring 14 Dec')
    expect(rows[0].assistantName).toBe('Rym')
  })

  it('leaves missing data empty', () => {
    expect(rows[1].flash).toBeUndefined()
    expect(subLabel(rows[1], now)).toBe('')
    expect(lastLogLabel(rows[1].flash?.last_log_at, now)).toBe('Never')
  })

  it('labels last log by calendar day and sorts', () => {
    expect(lastLogLabel(rows[0].flash?.last_log_at, now)).toBe('3 days ago')
    expect(sortRows(rows, 'name').map((r) => r.id)).toEqual(['b', 'a'])
    expect(sortRows(rows, 'last_log').map((r) => r.id)).toEqual(['a', 'b'])
    expect(sortRows(rows, 'subscription').map((r) => r.id)).toEqual(['a', 'b'])
  })
})
