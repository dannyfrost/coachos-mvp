'use client'

import { useState } from 'react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import type { Report, ReportRow, TabKey } from '../_lib/shape'
import s from '../screens.module.css'

// key, tab, value column, row action
const TABS: [TabKey, string, string, string][] = [
  ['atRisk', 'At risk', 'Subscription', 'Message'],
  ['slipping', 'Slipping', 'This week', 'Message'],
  ['waiting', 'Waiting', 'Since', 'Reply'],
  ['planCheck', 'Plan check', '14 days', 'Open file'],
  ['praise', 'Praise', '14 days', 'Message'],
]

function Value({ value }: { value: ReportRow['value'] }) {
  const { text, days, spark } = value
  let graphic = null
  if (spark) {
    const lo = Math.min(...spark)
    const span = Math.max(...spark) - lo
    const points = spark.map((y, i) => `${(i * 56) / (spark.length - 1)},${span ? 18 - ((y - lo) / span) * 18 : 9}`).join(' ')
    graphic = (
      <svg className={s.spark} viewBox="0 0 56 18" aria-hidden="true">
        <polyline points={points} />
      </svg>
    )
  } else if (days !== undefined) {
    graphic = (
      <span className={s.days} aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => (
          <i key={i} data-on={i < days ? '' : undefined} />
        ))}
      </span>
    )
  }
  return (
    <span className={s.v}>
      {graphic}
      {text}
    </span>
  )
}

export default function ReportsClient({ report, loadFailed }: { report: Report; loadFailed?: boolean }) {
  const [tab, setTab] = useState<TabKey>('atRisk')
  const [handled, setHandled] = useState<Set<string>>(new Set())
  const [busy, setBusy] = useState<string | null>(null)
  const [error, setError] = useState('')

  const rowsOf = (key: TabKey) => report.tabs[key].filter(r => !handled.has(r.key))
  const [, , head, action] = TABS.find(t => t[0] === tab)!
  const rows = rowsOf(tab)
  const { range, pct, change } = report.summary

  async function handle(row: ReportRow) {
    setBusy(row.key)
    setError('')
    const supabase = createSupabaseBrowserClient()
    const results = await Promise.all(row.absenceIds!.map(id => supabase.rpc('resolve_absence', { p_event_id: id })))
    setBusy(null)
    const failed = results.find(r => r.error)
    if (failed?.error) {
      setError(`${row.client}: ${failed.error.message}`)
      return
    }
    setHandled(prev => new Set(prev).add(row.key))
  }

  return (
    <div className={`screen ${s.page}`}>
      <div className="bar">
        <div className="qtabs">
          {TABS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={tab === key} onClick={() => setTab(key)}>
              {label}
              <sup>{rowsOf(key).length}</sup>
            </button>
          ))}
        </div>
        {pct !== null && (
          <div className={s.sum}>
            {range}: <b>{pct}%</b> check-ins
            {change ? `, ${Math.abs(change)} ${change < 0 ? 'down' : 'up'}` : ''}
          </div>
        )}
      </div>
      {loadFailed && (
        <p role="alert" className={`${s.note} bad`}>
          Some data could not be loaded, so these lists may be incomplete. Reload the page.
        </p>
      )}
      {error && <p role="alert" className={`${s.note} bad`}>{error}</p>}

      <div className={`r cols ${s.report}`}>
        <span>Client</span>
        <span>{head}</span>
        <span>Context</span>
        <span>With</span>
        <span />
      </div>
      {rows.map(r => (
        <div key={r.key} className={`r ${s.report}`}>
          <span className={`cut ${s.name}`}>
            <a href={`/clients/${r.clientId}`}>{r.client}</a>
          </span>
          <Value value={r.value} />
          <span className="cut mute" title={r.context}>{r.context}</span>
          <span className="cut mute">{r.staff}</span>
          {r.absenceIds ? (
            <button type="button" className="b" disabled={busy === r.key} onClick={() => handle(r)}>
              Handled
            </button>
          ) : (
            <a className="b" href={action === 'Open file' ? `/clients/${r.clientId}` : `/messages/${r.clientId}`}>
              {action}
            </a>
          )}
        </div>
      ))}
      {rows.length === 0 && <p className="empty">Nobody here.</p>}

      <details className={s.totals}>
        <summary>All totals</summary>
        {report.totals.map(([label, value]) => (
          <div key={label} className={`r ${s.total}`}>
            <span className="mute">{label}</span>
            <span>{value}</span>
          </div>
        ))}
      </details>
    </div>
  )
}
