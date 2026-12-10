'use client'

import { useState } from 'react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import { CHECKED_VISIBLE_DAYS } from '../../../../lib/alert-visibility'
import s from '../../reports/screens.module.css'

type Level = '24h' | '48h' | '72h'
type Action = 'pending' | 'message_sent' | 'escalated_to_coach' | 'resolved'

export type AlertRow = {
  id: string
  client_id: string
  client_name: string
  trigger_date: string
  level: Level
  action_taken: Action
  handled_by_name: string | null
  created_at: string
  resolved_at: string | null
}

function fmtDate(iso: string): string {
  const d = new Date(iso)
  const year = d.getUTCFullYear() === new Date().getUTCFullYear() ? undefined : 'numeric'
  return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year, timeZone: 'UTC' })
}

const LEVEL_FILTERS: (Level | 'all')[] = ['all', '24h', '48h', '72h']
const TABS: [Action | 'all', string][] = [
  ['pending', 'Open'],
  ['message_sent', 'Message sent'],
  ['escalated_to_coach', 'Escalated'],
  ['resolved', 'Resolved'],
  ['all', 'All'],
]

export default function AlertsClient({ events: initialEvents }: { events: AlertRow[] }) {
  const [events, setEvents] = useState(initialEvents)
  const [levelFilter, setLevelFilter] = useState<Level | 'all'>('all')
  const [statusFilter, setStatusFilter] = useState<Action | 'all'>('pending')
  const [actionLoading, setActionLoading] = useState<string | null>(null)
  const [rowError, setRowError] = useState<Record<string, string>>({})

  const [bulkLoading, setBulkLoading] = useState<'check' | 'clear' | null>(null)
  const [bulkError, setBulkError] = useState('')
  const [asking, setAsking] = useState<'check' | 'clear' | null>(null)

  const filtered = events.filter(e => {
    if (levelFilter !== 'all' && e.level !== levelFilter) return false
    if (statusFilter !== 'all' && e.action_taken !== statusFilter) return false
    return true
  })

  async function handleAction(event: AlertRow, action: Action) {
    setActionLoading(event.id)
    setRowError(prev => ({ ...prev, [event.id]: '' }))
    const supabase = createSupabaseBrowserClient()
    const { error } =
      action === 'resolved'
        ? await supabase.rpc('resolve_absence', { p_event_id: event.id })
        : await supabase.rpc('mark_absence_handled', { p_event_id: event.id, p_action: action })
    setActionLoading(null)
    if (error) {
      setRowError(prev => ({ ...prev, [event.id]: error.message }))
      return
    }
    setEvents(prev =>
      prev.map(e =>
        e.id === event.id
          ? { ...e, action_taken: action, handled_by_name: 'You', resolved_at: action === 'resolved' ? new Date().toISOString() : e.resolved_at }
          : e
      )
    )
  }

  const openCount = filtered.filter(e => e.action_taken === 'pending').length
  const checkedCount = filtered.length - openCount

  async function clearAlert(event: AlertRow) {
    setActionLoading(event.id)
    setRowError(prev => ({ ...prev, [event.id]: '' }))
    const { data, error } = await createSupabaseBrowserClient()
      .from('absence_events')
      .update({ cleared_at: new Date().toISOString() })
      .eq('id', event.id)
      .neq('action_taken', 'pending')
      .select('id')
    setActionLoading(null)
    // RLS silently skips rows the user may not update, so zero rows is a failure too.
    if (error || !data?.length) {
      setRowError(prev => ({ ...prev, [event.id]: error?.message ?? 'Could not clear this alert.' }))
      return
    }
    setEvents(prev => prev.filter(e => e.id !== event.id))
  }

  const question =
    asking === 'check'
      ? `Mark ${openCount} open ${openCount === 1 ? 'alert' : 'alerts'} as checked? They are recorded as resolved and leave this list after ${CHECKED_VISIBLE_DAYS} days.`
      : `Clear ${checkedCount} checked ${checkedCount === 1 ? 'alert' : 'alerts'} from this list? History is kept in client profiles and reports.`

  async function bulk(kind: 'check' | 'clear') {
    setAsking(null)
    setBulkLoading(kind)
    setBulkError('')
    const supabase = createSupabaseBrowserClient()
    const now = new Date().toISOString()
    let patch: { action_taken: Action; resolved_at: string; handled_by: string } | { cleared_at: string }
    if (kind === 'check') {
      const { data } = await supabase.auth.getUser()
      if (!data.user) {
        setBulkLoading(null)
        setBulkError('Your session expired. Sign in again.')
        return
      }
      patch = { action_taken: 'resolved', resolved_at: now, handled_by: data.user.id }
    } else {
      patch = { cleared_at: now }
    }

    // Filter on the server instead of listing ids (a big backlog overflows the URL).
    // The created_at bound leaves alerts that arrived after this page loaded untouched.
    const newest = events.reduce((max, e) => (e.created_at > max ? e.created_at : max), '')
    let query = supabase.from('absence_events').update(patch).lte('created_at', newest)
    query = kind === 'check' ? query.eq('action_taken', 'pending') : query.neq('action_taken', 'pending').is('cleared_at', null)
    if (levelFilter !== 'all') query = query.eq('level', levelFilter)
    if (statusFilter !== 'all') query = query.eq('action_taken', statusFilter)
    const { data, error } = await query.select('id')
    setBulkLoading(null)
    if (error || !data?.length) {
      setBulkError(error?.message ?? 'No alerts were updated. You may not have permission for these clients.')
      return
    }
    const ids = new Set(data.map(r => r.id))
    setEvents(prev =>
      kind === 'clear'
        ? prev.filter(e => !ids.has(e.id))
        : prev.map(e => (ids.has(e.id) ? { ...e, action_taken: 'resolved', handled_by_name: 'You', resolved_at: now } : e))
    )
  }

  function pick(status: Action | 'all', level: Level | 'all') {
    setStatusFilter(status)
    setLevelFilter(level)
    setAsking(null) // the question counted the old filter
  }

  return (
    <div className={`screen ${s.page}`}>
      <div className="bar">
        <div className="qtabs">
          {TABS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={statusFilter === key} onClick={() => pick(key, levelFilter)}>
              {label}
              <sup>{key === 'all' ? events.length : events.filter(e => e.action_taken === key).length}</sup>
            </button>
          ))}
        </div>
        <select className={s.field} aria-label="Absence length" value={levelFilter} onChange={e => pick(statusFilter, e.target.value as Level | 'all')}>
          {LEVEL_FILTERS.map(l => (
            <option key={l} value={l}>
              {l === 'all' ? 'All lengths' : l}
            </option>
          ))}
        </select>
        {openCount > 0 && (
          <button type="button" className="b" disabled={bulkLoading !== null} onClick={() => setAsking('check')}>
            {bulkLoading === 'check' ? 'Marking…' : `Mark all checked (${openCount})`}
          </button>
        )}
        {checkedCount > 0 && (
          <button type="button" className="b" disabled={bulkLoading !== null} onClick={() => setAsking('clear')}>
            {bulkLoading === 'clear' ? 'Clearing…' : `Clear checked (${checkedCount})`}
          </button>
        )}
      </div>

      {asking && (
        <div className={s.strip} role="alertdialog" aria-label={question}>
          <span className={s.grow}>{question}</span>
          <button type="button" className="b" onClick={() => bulk(asking)}>
            Confirm
          </button>
          <button type="button" className="b" autoFocus onClick={() => setAsking(null)}>
            Cancel
          </button>
        </div>
      )}
      {bulkError && <p role="alert" className={`${s.note} bad`}>{bulkError}</p>}

      <div className={`r cols ${s.alert}`}>
        <span>Client</span>
        <span>Silent</span>
        <span>Since</span>
        <span>Handled by</span>
        <span />
      </div>
      {filtered.map(e => {
        const busy = actionLoading === e.id
        const open = e.action_taken !== 'resolved'
        const handler = e.handled_by_name ?? (e.action_taken === 'pending' ? 'Not handled yet' : 'Handled')
        const detail = e.resolved_at ? `${handler}, resolved ${fmtDate(e.resolved_at)}` : handler
        return (
          <div key={e.id} className={`r ${s.alert}`}>
            <span className={`cut ${s.name}`}>
              <a href={`/clients/${e.client_id}`} title="Open client file">{e.client_name}</a>
            </span>
            <span className={`${s.v}${e.level === '72h' && e.action_taken === 'pending' ? ' bad' : ''}`}>{parseInt(e.level, 10)} hours</span>
            <span>{fmtDate(e.trigger_date)}</span>
            <span className="cut mute" title={detail}>{detail}</span>
            <span className={s.acts}>
              <a className="b" href={`/messages/${e.client_id}`}>Message</a>
              {open && e.action_taken !== 'message_sent' && (
                <button type="button" className="b" disabled={busy} onClick={() => handleAction(e, 'message_sent')}>Mark sent</button>
              )}
              {open && e.action_taken !== 'escalated_to_coach' && (
                <button type="button" className="b" disabled={busy} onClick={() => handleAction(e, 'escalated_to_coach')}>Escalate</button>
              )}
              {open && (
                <button type="button" className="b" disabled={busy} onClick={() => handleAction(e, 'resolved')}>Resolve</button>
              )}
              {e.action_taken !== 'pending' && (
                <button type="button" className="b" disabled={busy || bulkLoading !== null} onClick={() => clearAlert(e)}>Clear</button>
              )}
            </span>
            {rowError[e.id] && <span role="alert" className="bad" style={{ gridColumn: '1 / -1' }}>{rowError[e.id]}</span>}
          </div>
        )
      })}
      {filtered.length === 0 && <p className="empty">No alerts here.</p>}
      <p className={s.note}>Checked alerts disappear after {CHECKED_VISIBLE_DAYS} days. Open alerts stay until you check them.</p>
    </div>
  )
}
