import { describe, expect, it } from 'vitest'
import { buildReport, type ReportInput } from './shape'

const day = (n: number) => new Date(Date.UTC(2026, 11, 9 - n)).toISOString().slice(0, 10) // n days ago
const logs = (id: string, ago: number[], weight: (n: number) => number | null = () => null) =>
  ago.map(n => ({ client_id: id, log_date: day(n), weight: weight(n) }))
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i)

const base: ReportInput = {
  now: new Date('2026-12-09T12:00:00Z'),
  timeZone: 'UTC',
  clients: [
    { id: 'slip', name: 'Slip', status: 'active' },
    { id: 'flat', name: 'Flat', status: 'active' },
    { id: 'good', name: 'Good', status: 'active' },
  ],
  logs: [
    ...logs('slip', [5, 6, 7, ...range(8, 14)]),
    ...logs('flat', range(1, 14), () => 80),
    ...logs('good', range(1, 14), n => 80 + n / 5),
  ],
  subscriptions: [
    { client_id: 'slip', status: 'active', end_date: day(-6) },
    { client_id: 'flat', status: 'expired', end_date: day(37) },
    { client_id: 'good', status: 'expired', end_date: day(40) },
    { client_id: 'good', status: 'active', end_date: day(-60) }, // renewed: not at risk
  ],
  messages: [{ sender_id: 'good', content: ' ', created_at: '2026-12-09T11:42:00Z' }],
  absences: [
    { id: 'a', client_id: 'slip', level: '24h', action_taken: 'pending', created_at: '2026-12-06T00:00:00Z', resolved_at: null },
    { id: 'b', client_id: 'slip', level: '48h', action_taken: 'pending', created_at: '2026-12-07T00:00:00Z', resolved_at: null },
  ],
  plans: [{ client_id: 'flat', title: 'Cut', assigned_at: '2026-11-02T00:00:00Z' }],
  staff: [{ user_id: 's', name: 'Karim', status: 'active' }],
  assignments: [{ staff_id: 's', client_id: 'slip' }],
  flashCards: [],
}

describe('buildReport', () => {
  const { tabs, summary } = buildReport(base)
  const brief = (rows: typeof tabs.atRisk) => rows.map(r => [r.client, r.value.text, r.context])

  it('puts savable subscriptions before lapsed ones and uses the latest subscription', () => {
    expect(brief(tabs.atRisk)).toEqual([
      ['Slip', '6 days left', 'Ends 15 Dec, silent 5 days'],
      ['Flat', '37 days over', 'Expired 2 Nov'],
    ])
    expect(tabs.atRisk[0].staff).toBe('Karim')
  })
  it('compares finished weeks for slipping', () => {
    expect(brief(tabs.slipping)).toEqual([['Slip', '3 of 7', 'Was 7 of 7']])
    expect(summary).toEqual({ range: '2 to 8 Dec', pct: 81, change: -19 })
  })
  it('lists unread messages, then one row per client with open absences', () => {
    expect(brief(tabs.waiting)).toEqual([
      ['Good', '11:42', 'Photo'],
      ['Slip', '48 hours', 'Absence, not handled yet'],
    ])
    expect(tabs.waiting[1].absenceIds).toEqual(['a', 'b'])
  })
  it('splits stalled weight from progress', () => {
    expect(brief(tabs.planCheck)).toEqual([['Flat', '0.0 kg', 'Cut, since 2 Nov']])
    expect(brief(tabs.praise)).toEqual([['Good', '-2.6 kg', 'Logged 14 of 14 days']])
  })
  it('survives an empty workspace', () => {
    const empty = buildReport({ ...base, clients: [], logs: [], subscriptions: [], messages: [], absences: [] })
    expect(empty.summary.pct).toBeNull()
    expect(Object.values(empty.tabs).flat()).toEqual([])
  })
})
