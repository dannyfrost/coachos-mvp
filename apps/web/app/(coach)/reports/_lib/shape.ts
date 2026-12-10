// Pure shaping for /reports: who needs the coach today, plus the quiet totals.

export type ReportInput = {
  now: Date
  timeZone: string
  clients: { id: string; name: string; status: string }[]
  logs: { client_id: string; log_date: string; weight: number | null }[] // from 14 days ago to today
  subscriptions: { client_id: string; status: string; end_date: string }[]
  messages: { sender_id: string; content: string; created_at: string }[] // unread, to the coach
  absences: { id: string; client_id: string; level: string; action_taken: string; created_at: string; resolved_at: string | null }[]
  plans: { client_id: string; title: string; assigned_at: string }[] // active assignments
  staff: { user_id: string; name: string; status: string }[]
  assignments: { staff_id: string; client_id: string }[]
  flashCards: { status: string }[]
}

export type TabKey = 'atRisk' | 'slipping' | 'waiting' | 'planCheck' | 'praise'

export type ReportRow = {
  key: string
  clientId: string
  client: string
  value: { text: string; days?: number; spark?: number[] }
  context: string
  staff: string
  absenceIds?: string[] // set: the row action marks these resolved
}

export type Report = {
  tabs: Record<TabKey, ReportRow[]>
  summary: { range: string; pct: number | null; change: number | null }
  totals: [string, string][]
}

const DAY = 86_400_000
const shift = (date: string, n: number) => new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10)
const between = (from: string, to: string) => Math.round((Date.parse(to) - Date.parse(from)) / DAY)
const short = (date: string) => new Date(`${date}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' })
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`

export function dateIn(at: Date, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(at)
}

export function buildReport(input: ReportInput): Report {
  const { clients, logs, subscriptions, absences } = input
  const today = dateIn(input.now, input.timeZone)
  // "This week" is the 7 finished days: today's check-in may simply not be in yet.
  const week = Array.from({ length: 7 }, (_, i) => shift(today, i - 7))
  const before = week.map(d => shift(d, -7))

  const staffName = new Map(input.staff.map(s => [s.user_id, s.name]))
  const staffOf = (clientId: string) =>
    input.assignments.filter(a => a.client_id === clientId).map(a => staffName.get(a.staff_id)).filter(Boolean).join(', ') || 'None'
  const row = (c: { id: string; name: string }, value: ReportRow['value'], context: string, key = c.id): ReportRow => ({
    key,
    clientId: c.id,
    client: c.name,
    value,
    context,
    staff: staffOf(c.id),
  })

  const logsBy = new Map<string, Map<string, number | null>>()
  for (const l of logs) {
    const days = logsBy.get(l.client_id) ?? new Map<string, number | null>()
    days.set(l.log_date, l.weight)
    logsBy.set(l.client_id, days)
  }
  const logged = (clientId: string, dates: string[]) => dates.filter(d => logsBy.get(clientId)?.has(d)).length

  const active = clients.filter(c => c.status === 'active')
  const gone = new Set(['pending', 'banned', 'deactivated'])

  // At risk: the latest subscription of each client is over, overdue, or ends within 7 days.
  const latest = new Map<string, ReportInput['subscriptions'][number]>()
  for (const s of subscriptions) {
    const seen = latest.get(s.client_id)
    if (!seen || s.end_date > seen.end_date) latest.set(s.client_id, s)
  }
  const atRisk = clients
    .filter(c => !gone.has(c.status))
    .flatMap(c => {
      const sub = latest.get(c.id)
      if (!sub) return []
      const left = between(today, sub.end_date)
      if (sub.status === 'active' && left > 7) return []
      if (left < 0) return [{ left, row: row(c, { text: `${plural(-left, 'day')} over` }, `Expired ${short(sub.end_date)}`) }]
      const days = [...(logsBy.get(c.id)?.keys() ?? [])].sort()
      const silent = days.length ? between(days[days.length - 1], today) : null
      const quiet = silent === null ? ', no check-in in 14 days' : silent >= 2 ? `, silent ${silent} days` : ''
      const text = sub.status === 'active' ? `${plural(left, 'day')} left` : sub.status === 'overdue' ? 'Overdue' : 'Expired'
      return [{ left, row: row(c, { text }, `Ends ${short(sub.end_date)}${quiet}`) }]
    })
    // Still savable first (soonest end), then lapsed (most recent first).
    .sort((a, b) => Number(a.left < 0) - Number(b.left < 0) || Math.abs(a.left) - Math.abs(b.left))
    .map(x => x.row)

  // Slipping: at least 2 check-in days fewer than the week before.
  const slipping = active
    .map(c => ({ c, now: logged(c.id, week), was: logged(c.id, before) }))
    .filter(x => x.was - x.now >= 2)
    .sort((a, b) => b.was - b.now - (a.was - a.now))
    .map(x => row(x.c, { text: `${x.now} of 7`, days: x.now }, `Was ${x.was} of 7`))

  // Waiting: unread client messages (oldest first), then absences nobody handled.
  const byId = new Map(clients.map(c => [c.id, c]))
  const unread = new Map<string, { first: string; last: string }>()
  for (const m of [...input.messages].sort((a, b) => a.created_at.localeCompare(b.created_at))) {
    unread.set(m.sender_id, { first: unread.get(m.sender_id)?.first ?? m.created_at, last: m.content })
  }
  const since = (iso: string) => {
    const at = new Date(iso)
    const day = dateIn(at, input.timeZone)
    return day === today
      ? at.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: input.timeZone })
      : short(day)
  }
  const waiting: ReportRow[] = [...unread].flatMap(([id, m]) => {
    const c = byId.get(id)
    return c ? [row(c, { text: since(m.first) }, m.last.trim() || 'Photo', `msg-${id}`)] : []
  })
  const open = new Map<string, { level: number; ids: string[] }>()
  for (const a of absences) {
    if (a.action_taken !== 'pending') continue
    const o = open.get(a.client_id) ?? { level: 0, ids: [] }
    open.set(a.client_id, { level: Math.max(o.level, parseInt(a.level, 10)), ids: [...o.ids, a.id] })
  }
  for (const [id, o] of [...open].sort((a, b) => b[1].level - a[1].level)) {
    const c = byId.get(id)
    if (c) waiting.push({ ...row(c, { text: `${o.level} hours` }, 'Absence, not handled yet', `abs-${id}`), absenceIds: o.ids })
  }

  // Plan check / praise: weight over the last 14 days, needing weigh-ins at least a week apart.
  const planCheck: { change: number; row: ReportRow }[] = []
  const praise: { change: number; row: ReportRow }[] = []
  const fortnight = [...before, ...week]
  for (const c of active) {
    const weighed = [...(logsBy.get(c.id) ?? [])]
      .filter((e): e is [string, number] => e[1] !== null)
      .sort((a, b) => a[0].localeCompare(b[0]))
    if (weighed.length < 2 || between(weighed[0][0], weighed[weighed.length - 1][0]) < 7) continue
    const spark = weighed.map(e => Number(e[1]))
    const change = Math.round((spark[spark.length - 1] - spark[0]) * 10) / 10
    const value = { text: `${change > 0 ? '+' : ''}${change.toFixed(1)} kg`, spark }
    const count = logged(c.id, fortnight)
    const plan = input.plans.filter(p => p.client_id === c.id).sort((a, b) => b.assigned_at.localeCompare(a.assigned_at))[0]
    // A plan younger than 14 days cannot be judged on this window.
    if (change >= -0.5 && plan && plan.assigned_at.slice(0, 10) <= fortnight[0]) {
      planCheck.push({ change, row: row(c, value, `${plan.title}, since ${short(plan.assigned_at.slice(0, 10))}`) })
    } else if (change <= -1 && count >= 12) {
      praise.push({ change, row: row(c, value, `Logged ${count} of 14 days`) })
    }
  }

  const rate = (dates: string[]) =>
    active.length ? Math.round((active.reduce((n, c) => n + logged(c.id, dates), 0) / (active.length * 7)) * 100) : null
  const pct = rate(week)
  const was = rate(before)

  const tally = <T,>(list: T[], of: (x: T) => string, key: string) => list.filter(x => of(x) === key).length
  const flash = (k: string) => tally(input.flashCards, f => f.status, k)
  const subs = (k: string) => tally(subscriptions, s => s.status, k)
  const level = (k: string) => tally(absences, a => a.level, k)
  const action = (k: string) => tally(absences, a => a.action_taken, k)
  const ending = subscriptions.filter(s => s.status === 'active' && s.end_date <= shift(today, 7)).map(s => s.end_date).sort()
  const hours = absences.flatMap(a => (a.resolved_at ? [(Date.parse(a.resolved_at) - Date.parse(a.created_at)) / 3_600_000] : []))
  const activeStaff = input.staff.filter(s => s.status === 'active')
  const lastSeven = Array.from({ length: 7 }, (_, i) => shift(today, i - 6))

  const totals: [string, string][] = [
    ['Clients', `${active.length} active of ${clients.length}, ${active.filter(c => logsBy.get(c.id)?.has(today)).length} checked in today`],
    ['Check-ins per day', lastSeven.map(d => `${short(d)}: ${active.filter(c => logsBy.get(c.id)?.has(d)).length}`).join(', ')],
    ['Flash cards', input.flashCards.length ? `${flash('green')} on track, ${flash('yellow')} need attention, ${flash('red')} at risk` : 'None computed yet'],
    ['Subscriptions', `${subs('active')} active, ${subs('expired')} expired, ${subs('overdue')} overdue`],
    ['Expiring within 7 days', ending.length ? `${ending.length}, nearest ${short(ending[0])}` : '0'],
    [
      'Clients per staff',
      activeStaff.map(s => `${s.name}: ${tally(input.assignments, a => a.staff_id, s.user_id)}`).join(', ') || 'No active staff',
    ],
    ['Absence events', `${absences.length} (24h ${level('24h')}, 48h ${level('48h')}, 72h ${level('72h')})`],
    ['Absence status', `${action('pending')} open, ${action('message_sent')} message sent, ${action('escalated_to_coach')} escalated, ${action('resolved')} resolved`],
    ['Average resolution', hours.length ? `${Math.round(hours.reduce((a, b) => a + b, 0) / hours.length)} hours` : 'No resolved events yet'],
  ]

  return {
    tabs: {
      atRisk,
      slipping,
      waiting,
      planCheck: planCheck.sort((a, b) => b.change - a.change).map(x => x.row),
      praise: praise.sort((a, b) => a.change - b.change).map(x => x.row),
    },
    summary: {
      range: `${week[0].slice(0, 7) === week[6].slice(0, 7) ? Number(week[0].slice(8)) : short(week[0])} to ${short(week[6])}`,
      pct,
      change: pct === null || was === null ? null : pct - was,
    },
    totals,
  }
}
