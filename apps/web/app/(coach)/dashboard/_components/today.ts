export type Client = { id: string; status: string; full_name: string | null }
export type FlashCard = {
  id: string
  client_id: string
  status: string
  reason: string | null
  notes: string | null
  last_log_at: string | null
}
export type Log = { client_id: string; log_date: string; weight: number | null; steps: number | null; questions: string | null }
export type Alert = { client_id: string; level: '24h' | '48h' | '72h'; trigger_date: string }
export type Tab = 'needs' | 'losing' | 'asked' | 'showed' | 'all'

export const DAYS = 14

export type Row = {
  id: string
  name: string
  clientStatus: string
  card: FlashCard | null
  kg: number | null
  change: number | null
  points: [day: number, kg: number][]
  steps: number | null
  stepsDate: string | null
  days: ({ steps: number | null } | null)[] // oldest first, null = no log
  logged: number
  today: boolean
  question: string | null
  questionDate: string | null
  why: string | null
  needsMe: boolean
  rank: number // 0 most urgent
}

const ALERT_TEXT = {
  '72h': 'No check-in for 3+ days',
  '48h': 'No check-in for 2 days',
  '24h': 'No check-in since yesterday',
}

export function dayBefore(date: string, n: number): string {
  return new Date(Date.parse(date) - n * 86_400_000).toISOString().slice(0, 10)
}

export function shortDate(date: string): string {
  return new Date(date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
}

/** `alerts` must be visible, unresolved and ordered most urgent first. */
export function buildRows(clients: Client[], cards: FlashCard[], logs: Log[], alerts: Alert[], today: string): Row[] {
  const dates = Array.from({ length: DAYS }, (_, i) => dayBefore(today, DAYS - 1 - i))
  const cardBy = new Map(cards.map(c => [c.client_id, c]))
  const alertBy = new Map<string, Alert>()
  for (const a of alerts) if (!alertBy.has(a.client_id)) alertBy.set(a.client_id, a)
  const logBy = new Map<string, Log>(logs.map(l => [`${l.client_id} ${l.log_date}`, l]))

  const rows: Row[] = []
  for (const c of clients) {
    const card = cardBy.get(c.id) ?? null
    const alert = alertBy.get(c.id)
    if (c.status !== 'active' && c.status !== 'paused' && !card && !alert) continue

    const mine = dates.map(d => logBy.get(`${c.id} ${d}`) ?? null)
    const points: Row['points'] = []
    let steps: number | null = null
    let stepsDate: string | null = null
    let question: string | null = null
    let questionDate: string | null = null
    let lastDate: string | null = null
    for (let i = 0; i < DAYS; i++) {
      const l = mine[i]
      if (!l) continue
      lastDate = l.log_date
      if (l.weight != null) points.push([i, Number(l.weight)])
      if (l.steps != null) { steps = l.steps; stepsDate = l.log_date }
      if (l.questions?.trim()) { question = l.questions.trim(); questionDate = l.log_date }
    }

    // The two existing signals: open absence alert, red/yellow flash card.
    const flagged = card?.status === 'red' || card?.status === 'yellow'
    const rank =
      alert?.level === '72h' || card?.status === 'red' ? 0
      : alert?.level === '48h' || card?.status === 'yellow' ? 1
      : alert ? 2
      : card ? 3 : 4
    let why = flagged ? card!.reason : null
    if (alert) {
      // Alerts are not auto-resolved, so one can outlive a later check-in.
      why = lastDate && lastDate >= alert.trigger_date
        ? `Open alert from ${shortDate(alert.trigger_date)}, logged since`
        : ALERT_TEXT[alert.level]
    }

    const kg = points.length ? points[points.length - 1][1] : null
    rows.push({
      id: c.id,
      name: c.full_name?.trim() || 'Unknown',
      clientStatus: c.status,
      card,
      kg,
      change: points.length > 1 ? Math.round((kg! - points[0][1]) * 10) / 10 : null,
      points,
      steps,
      stepsDate,
      days: mine.map(l => l && { steps: l.steps }),
      logged: mine.filter(Boolean).length,
      today: !!mine[DAYS - 1],
      question,
      questionDate,
      why,
      needsMe: flagged || !!alert,
      rank,
    })
  }

  const at = (r: Row) => (r.card?.last_log_at ? Date.parse(r.card.last_log_at) : 0)
  return rows.sort((a, b) => a.rank - b.rank || at(b) - at(a) || a.name.localeCompare(b.name))
}

export function rowsFor(tab: Tab, rows: Row[]): Row[] {
  if (tab === 'needs') return rows.filter(r => r.needsMe)
  if (tab === 'losing') return rows.filter(r => r.change != null && r.change < 0).sort((a, b) => a.change! - b.change!)
  if (tab === 'asked') return rows.filter(r => r.question).sort((a, b) => b.questionDate!.localeCompare(a.questionDate!))
  if (tab === 'showed') return rows.filter(r => r.today)
  return rows
}
