import { describe, expect, it } from 'vitest'
import { buildRows, rowsFor, type Alert, type Client, type FlashCard, type Log } from './today'

const client = (id: string, status = 'active'): Client => ({ id, status, full_name: id })
const card = (client_id: string, status: string): FlashCard => ({
  id: `f-${client_id}`, client_id, status, reason: `${status} reason`, notes: null, last_log_at: null,
})
const log = (client_id: string, log_date: string, weight: number | null, questions: string | null = null): Log => ({
  client_id, log_date, weight, steps: null, questions,
})

const TODAY = '2026-12-10'

describe('today rows', () => {
  const clients = ['green', 'red', 'alerted', 'new'].map(id => client(id)).concat(client('gone', 'deactivated'))
  const alerts: Alert[] = [
    { client_id: 'alerted', level: '48h', trigger_date: '2026-12-09' },
    { client_id: 'alerted', level: '24h', trigger_date: '2026-12-08' },
  ]
  const logs = [
    log('green', '2026-11-26', 99), // 15th day back: outside the window
    log('green', '2026-11-27', 80, 'old?'),
    log('green', TODAY, 78.4),
    log('red', '2026-12-01', 70),
  ]
  const rows = buildRows(clients, [card('green', 'green'), card('red', 'red')], logs, alerts, TODAY)
  const get = (id: string) => rows.find(r => r.id === id)!

  it('needs me = open alert or red/yellow card, most urgent first', () => {
    expect(rowsFor('needs', rows).map(r => r.id)).toEqual(['red', 'alerted'])
    expect(get('alerted').why).toBe('No check-in for 2 days')
    expect(get('red').why).toBe('red reason')
    expect(get('green').why).toBeNull()
  })

  it('uses only the 14-day window and never invents a change', () => {
    expect(get('green')).toMatchObject({ kg: 78.4, change: -1.6, logged: 2, today: true, question: 'old?' })
    expect(get('red')).toMatchObject({ kg: 70, change: null })
    expect(get('new')).toMatchObject({ kg: null, change: null, logged: 0 })
    expect(rowsFor('losing', rows).map(r => r.id)).toEqual(['green'])
    expect(rowsFor('showed', rows).map(r => r.id)).toEqual(['green'])
    expect(rowsFor('asked', rows).map(r => r.id)).toEqual(['green'])
  })

  it('hides inactive clients with nothing to show', () => {
    expect(rows.some(r => r.id === 'gone')).toBe(false)
  })

  it('does not claim silence when the client logged after the alert', () => {
    const [r] = buildRows([client('a')], [], [log('a', TODAY, null)],
      [{ client_id: 'a', level: '72h', trigger_date: '2026-12-08' }], TODAY)
    expect(r.why).toBe('Open alert from 8 Dec, logged since')
  })
})
