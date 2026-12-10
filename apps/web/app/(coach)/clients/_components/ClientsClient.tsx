'use client'

import { useState } from 'react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import { HEALTH_LABEL, lastLogLabel, sortRows, subLabel, type ClientRow, type FlashStatus, type SortKey, type UserStatus } from './roster'
import s from './clients.module.css'

function InviteForm({ onClose }: { onClose: () => void }) {
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [invited, setInvited] = useState<{ emailSent: boolean } | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    try {
      const supabase = createSupabaseBrowserClient()
      const { data: sessionData } = await supabase.auth.getSession()
      const token = sessionData.session?.access_token

      if (!token) {
        setError('Session expired. Please refresh and try again.')
        return
      }

      const res = await fetch('/api/clients/invite', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ email, full_name: fullName }),
      })

      const json = await res.json()

      if (!res.ok) {
        setError(json.error ?? 'Something went wrong.')
        return
      }

      setInvited({ emailSent: json.email_sent })
    } catch {
      setError('Network error. Please try again.')
    } finally {
      setLoading(false)
    }
  }

  if (invited) {
    return (
      <div className={s.invite} role="status">
        {invited.emailSent ? (
          <span>Client invited successfully. An activation email has been sent to them.</span>
        ) : (
          <span className={s.warn}>
            Client record was created, but the invite email could not be sent. Ask an admin to check email configuration
            before inviting real clients.
          </span>
        )}
        <button type="button" className="b" onClick={onClose}>Done</button>
      </div>
    )
  }

  return (
    <form className={s.invite} onSubmit={handleSubmit}>
      <input className={s.field} required autoFocus minLength={2} maxLength={100} value={fullName} onChange={e => setFullName(e.target.value)} placeholder="Full name" aria-label="Full name" />
      <input className={s.field} type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="Email" aria-label="Email" />
      <button type="submit" className="b main" disabled={loading}>{loading ? 'Sending…' : 'Send invite'}</button>
      {error && <span className="bad" role="alert">{error}</span>}
    </form>
  )
}

const TABS: [UserStatus | 'all', string][] = [
  ['all', 'All'],
  ['active', 'Active'],
  ['paused', 'Paused'],
  ['pending', 'Pending'],
  ['deactivated', 'Deactivated'],
]
const STATUS_LABEL: Record<UserStatus, string> = {
  active: 'Active',
  paused: 'Paused',
  pending: 'Pending',
  suspended: 'Suspended',
  banned: 'Banned',
  deactivated: 'Deactivated',
}
const HEALTH_CLASS: Record<FlashStatus, string> = { green: '', yellow: s.warn, red: s.badText }

type Rpc = 'pause_client' | 'unpause_client' | 'deactivate_client' | 'reactivate_client'
const AFTER: Record<Rpc, [UserStatus, string]> = {
  pause_client: ['paused', 'pause'],
  unpause_client: ['active', 'unpause'],
  deactivate_client: ['deactivated', 'deactivate'],
  reactivate_client: ['active', 'reactivate'],
}

export default function ClientsClient({ clients }: { clients: ClientRow[] }) {
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<UserStatus | 'all'>('all')
  const [flashFilter, setFlashFilter] = useState<FlashStatus | 'all'>('all')
  const [sortKey, setSortKey] = useState<SortKey>('name')
  const [inviting, setInviting] = useState(false)
  const [statusOverrides, setStatusOverrides] = useState<Record<string, UserStatus>>({})
  const [confirmingId, setConfirmingId] = useState<string | null>(null)
  const [actionLoadingId, setActionLoadingId] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const now = new Date()
  const known = clients.filter(c => c.platform_users)
  const statusOf = (c: ClientRow): UserStatus => statusOverrides[c.id] ?? c.platform_users!.status

  async function run(rpc: Rpc, clientId: string) {
    setActionLoadingId(clientId)
    setActionError(null)
    const supabase = createSupabaseBrowserClient()
    const { error } = await supabase.rpc(rpc, { p_client_id: clientId })
    setActionLoadingId(null)
    setConfirmingId(null)
    if (error) setActionError(`Could not ${AFTER[rpc][1]} client. Try again.`)
    else setStatusOverrides(o => ({ ...o, [clientId]: AFTER[rpc][0] }))
  }

  const q = search.toLowerCase()
  const rows = sortRows(
    known.filter(c => {
      const pu = c.platform_users!
      if (statusFilter !== 'all' && statusOf(c) !== statusFilter) return false
      if (flashFilter !== 'all' && c.flash?.status !== flashFilter) return false
      return !q || pu.full_name.toLowerCase().includes(q) || pu.email.toLowerCase().includes(q)
    }),
    sortKey,
  )

  const sortHead = (key: SortKey, label: string) => (
    <button type="button" className={s.sort} aria-pressed={sortKey === key} onClick={() => setSortKey(key)}>
      {label}
    </button>
  )

  return (
    <div className={`screen ${s.screen}`}>
      <div className="bar">
        <div className="qtabs">
          {TABS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={statusFilter === key} onClick={() => setStatusFilter(key)}>
              {label}
              <sup>{key === 'all' ? known.length : known.filter(c => statusOf(c) === key).length}</sup>
            </button>
          ))}
        </div>
        <div className={s.find}>
          <input className={s.field} type="search" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search name or email" aria-label="Search" />
          <select className={s.field} aria-label="Filter by health" value={flashFilter} onChange={e => setFlashFilter(e.target.value as FlashStatus | 'all')}>
            <option value="all">All health</option>
            {(Object.keys(HEALTH_LABEL) as FlashStatus[]).map(k => (
              <option key={k} value={k}>{HEALTH_LABEL[k]}</option>
            ))}
          </select>
          <button type="button" className="b main" aria-expanded={inviting} onClick={() => setInviting(v => !v)}>Add client</button>
        </div>
      </div>

      {inviting && <InviteForm onClose={() => setInviting(false)} />}
      {actionError && <p className={`bad ${s.error}`} role="alert">{actionError}</p>}

      <div className={`r cols ${s.row} ${s.head}`}>
        {sortHead('name', 'Client')}
        <span>Status</span>
        <span>Assistant</span>
        <span>Health</span>
        {sortHead('last_log', 'Last log')}
        {sortHead('subscription', 'Subscription')}
        <span />
      </div>

      {rows.length === 0 ? (
        <div className="empty">{known.length === 0 ? 'No clients yet.' : 'No clients match.'}</div>
      ) : (
        rows.map(c => {
          const pu = c.platform_users!
          const status = statusOf(c)
          const busy = actionLoadingId === c.id
          const lastLog = c.flash?.last_log_at
          const sub = subLabel(c, now)
          const subClass = c.expiringSoon || c.subscription?.status === 'overdue' ? s.warn : c.subscription?.status === 'expired' ? s.badText : sub ? '' : 'mute'
          return (
            <div key={c.id} className={`r ${s.row}`}>
              <a href={`/clients/${c.id}`} className={s.who}>
                <strong className="cut">{pu.full_name}</strong>
                <small className="cut mute">{pu.email}</small>
              </a>
              <span className={`${s.status} ${status === 'active' ? '' : 'mute'}`}>{STATUS_LABEL[status] ?? status}</span>
              <span className={`${s.assistant} cut ${c.assistantName ? '' : 'mute'}`}>{c.assistantName ?? 'No assistant'}</span>
              <span className={`${s.health} ${c.flash ? HEALTH_CLASS[c.flash.status] : ''}`}>{c.flash ? HEALTH_LABEL[c.flash.status] : ''}</span>
              <span className={s.log} title={lastLog ? new Date(lastLog).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }) : undefined}>
                <span className={s.narrow}>Log: </span>
                {lastLogLabel(lastLog, now)}
              </span>
              <span className={`${s.sub} ${subClass}`}>{sub || 'No subscription'}</span>
              <span className={s.acts}>
                {status === 'deactivated' ? (
                  <button type="button" className="b" disabled={busy} onClick={() => run('reactivate_client', c.id)}>{busy ? '…' : 'Reactivate'}</button>
                ) : confirmingId === c.id ? (
                  <>
                    <button type="button" className={`b ${s.danger}`} disabled={busy} onClick={() => run('deactivate_client', c.id)}>{busy ? '…' : 'Confirm'}</button>
                    <button type="button" className="b" disabled={busy} onClick={() => setConfirmingId(null)}>Cancel</button>
                  </>
                ) : (
                  <>
                    {status === 'active' && <button type="button" className="b" disabled={busy} onClick={() => run('pause_client', c.id)}>{busy ? '…' : 'Pause'}</button>}
                    {status === 'paused' && <button type="button" className="b" disabled={busy} onClick={() => run('unpause_client', c.id)}>{busy ? '…' : 'Unpause'}</button>}
                    <button type="button" className="b" disabled={busy} onClick={() => setConfirmingId(c.id)}>Deactivate</button>
                  </>
                )}
              </span>
            </div>
          )
        })
      )}
    </div>
  )
}
