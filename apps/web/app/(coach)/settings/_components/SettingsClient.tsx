'use client'

import { useState } from 'react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import { enablePush } from '../../../../lib/push'
import s from './settings.module.css'

const TIMEZONES =
  typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC', 'America/New_York', 'Europe/London']

type Props = {
  roster: { name: string; days: number | null }[]
  coachName: string
  coachEmail: string
  workspaceName: string
  timezone: string
  absenceWarningDays: number
  absenceCriticalDays: number
  weightStagnationDays: number
  escalation24h: boolean
  escalation48h: boolean
  escalation72h: boolean
}

export default function SettingsClient(initial: Props) {
  const [workspaceName, setWorkspaceName] = useState(initial.workspaceName)
  const [timezone, setTimezone] = useState(initial.timezone)
  const [absenceWarningDays, setAbsenceWarningDays] = useState(initial.absenceWarningDays)
  const [absenceCriticalDays, setAbsenceCriticalDays] = useState(initial.absenceCriticalDays)
  const [weightStagnationDays, setWeightStagnationDays] = useState(initial.weightStagnationDays)
  const [escalation24h, setEscalation24h] = useState(initial.escalation24h)
  const [escalation48h, setEscalation48h] = useState(initial.escalation48h)
  const [escalation72h, setEscalation72h] = useState(initial.escalation72h)

  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [dirty, setDirty] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const [pushBusy, setPushBusy] = useState(false)
  const [pushMsg, setPushMsg] = useState<string | null>(null)

  async function handleEnablePush() {
    setPushBusy(true)
    setPushMsg(null)
    const r = await enablePush()
    setPushBusy(false)
    setPushMsg(
      r === 'granted'
        ? 'Notifications enabled on this device.'
        : r === 'denied'
          ? 'Blocked. Allow notifications for this site in your browser settings.'
          : r === 'unsupported'
            ? 'This browser does not support push notifications.'
            : 'Could not enable. Try again.'
    )
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setSaved(false)
    setError(null)

    const supabase = createSupabaseBrowserClient()
    const {
      data: { user },
    } = await supabase.auth.getUser()
    if (!user) {
      setSaving(false)
      setError('Session expired. Refresh and try again.')
      return
    }

    const { error: updateError } = await supabase
      .from('coaches')
      .update({
        workspace_name: workspaceName,
        timezone,
        settings: {
          absence_warning_days: absenceWarningDays,
          absence_critical_days: absenceCriticalDays,
          weight_stagnation_days: weightStagnationDays,
          escalation_24h: escalation24h,
          escalation_48h: escalation48h,
          escalation_72h: escalation72h,
        },
        updated_at: new Date().toISOString(),
      })
      .eq('id', user.id)

    setSaving(false)
    if (updateError) {
      setError(updateError.message)
      return
    }
    setSaved(true)
    setDirty(false)
  }

  const zones = TIMEZONES.includes(timezone) ? TIMEZONES : [timezone, ...TIMEZONES]
  const yellow = Math.max(1, absenceWarningDays || 1)
  const red = Math.max(yellow + 1, absenceCriticalDays || 1)
  const maxSeen = initial.roster.reduce((m, p) => Math.max(m, p.days ?? 0), 0)
  const span = Math.max(Math.round(red * 1.5), Math.min(maxSeen, 30) + 1)
  const bandOf = (d: number, y: number, r: number) => (d > r ? 'red' : d > y ? 'yellow' : 'green') as 'green' | 'yellow' | 'red'
  const NEVER = 9999
  const base = initial.roster
    .map(p => ({ name: p.name, never: p.days === null, days: p.days ?? NEVER }))
    .sort((x, y2) => y2.days - x.days)
  const seen: Record<number, number> = {}
  const people = base.map(p => {
    const shown = Math.min(p.days, span)
    const stack = (seen[shown] = (seen[shown] ?? -1) + 1)
    return { ...p, band: bandOf(p.days, yellow, red), stack }
  })
  const count = { green: 0, yellow: 0, red: 0 }
  people.forEach(p => count[p.band]++)
  const moved = base
    .map(p => ({ name: p.name, from: bandOf(p.days, initial.absenceWarningDays, initial.absenceCriticalDays), to: bandOf(p.days, yellow, red) }))
    .filter(m => m.from !== m.to)
  const days = [
    ['Yellow after', 'No check-in for this long.', 'warn', absenceWarningDays, setAbsenceWarningDays],
    ['Red after', 'No check-in for this long.', 'crit', absenceCriticalDays, setAbsenceCriticalDays],
    ['Weight stuck after', 'Weight unchanged over this window.', '', weightStagnationDays, setWeightStagnationDays],
  ] as const
  const escalations = [
    ['24 hours', 'First missed check-in.', escalation24h, setEscalation24h],
    ['48 hours', 'Second missed check-in.', escalation48h, setEscalation48h],
    ['72 hours', 'Third missed check-in. Urgent.', escalation72h, setEscalation72h],
  ] as const
  const status = error ?? (saved ? 'Saved' : dirty ? 'Unsaved changes' : 'All changes saved')

  return (
    <div className="screen">
      <form
        className={s.wrap}
        onSubmit={handleSave}
        onChange={() => {
          setDirty(true)
          setSaved(false)
        }}
      >
        <div className={s.head}>
          <h1>Settings</h1>
          <span>{workspaceName}</span>
        </div>

        <section className={s.sec}>
          <header>
            <h2>Workspace</h2>
            <p>Your name on the account, your clock, and how you get pinged.</p>
          </header>
          <div>
            <div className={s.row}>
              <div className={s.lab}>
                <b>Workspace name</b>
              </div>
              <input className={s.input} required minLength={2} maxLength={50} aria-label="Workspace name" value={workspaceName} onChange={e => setWorkspaceName(e.target.value)} />
            </div>
            <div className={s.row}>
              <div className={s.lab}>
                <b>Timezone</b>
                <small>Used for daily check-in cut-offs.</small>
              </div>
              <select className={s.input} aria-label="Timezone" value={timezone} onChange={e => setTimezone(e.target.value)}>
                {zones.map(tz => (
                  <option key={tz} value={tz}>
                    {tz}
                  </option>
                ))}
              </select>
            </div>
            <div className={s.row}>
              <div className={s.who}>
                <div className={s.av} aria-hidden>
                  {(initial.coachName || initial.coachEmail).charAt(0)}
                </div>
                <div>
                  <b>{initial.coachName}</b>
                  <small>{initial.coachEmail}</small>
                </div>
              </div>
              <small className={s.lab}>Contact support to change these.</small>
            </div>
            <div className={s.row}>
              <div className={s.lab} role="status">
                <b>Notifications on this device</b>
                <small>{pushMsg ?? 'When a client messages you. On iPhone, add this site to your Home Screen first.'}</small>
              </div>
              <button type="button" className="b" disabled={pushBusy} onClick={handleEnablePush}>
                {pushBusy ? 'Enabling…' : 'Enable notifications'}
              </button>
            </div>
          </div>
        </section>

        <section className={s.sec}>
          <header>
            <h2>Client health</h2>
            <p>When a client turns yellow or red, and when flat weight counts as stuck.</p>
          </header>
          <div>
            <div className={s.gauge}>
              <div className={s.bar} aria-hidden>
                <i className={s.ok} style={{ flexGrow: yellow + 1 }} />
                <i className={s.warn} style={{ flexGrow: red - yellow }} />
                <i className={s.crit} style={{ flexGrow: Math.max(1, span - red) }} />
                {people.map((p, i) => (
                  <b key={i} className={s.pin} style={{ left: `${(Math.min(p.days, span) / span) * 100}%`, bottom: `${p.stack * 7}px` }} title={`${p.name}: ${p.days} days`} />
                ))}
              </div>
              <div className={s.ticks} aria-hidden>
                <span style={{ flexGrow: yellow + 1 }}>today</span>
                <span style={{ flexGrow: red - yellow }}>after {yellow}d</span>
                <span style={{ flexGrow: Math.max(1, span - red) }}>after {red}d</span>
              </div>
              <p className={s.sum}>
                {initial.roster.length === 0 ? (
                  'No active clients yet. Your limits apply once they start checking in.'
                ) : (
                  <>
                    With these limits, right now: <b className={s.gn}>{count.green} on track</b>, <b className={s.yl}>{count.yellow} yellow</b>, <b className={s.rd}>{count.red} red</b>.
                    {moved.length > 0 && <> Saving moves {moved.map(m => `${m.name} (${m.from} to ${m.to})`).join(', ')}.</>}
                  </>
                )}
              </p>
              {initial.roster.length > 0 && (
                <ul className={s.who2}>
                  {people.map((p, i) => (
                    <li key={i}>
                      <i className={`${s.dot} ${s[p.band === 'green' ? 'ok' : p.band === 'yellow' ? 'warn' : 'crit']}`} />
                      {p.name} <span>{p.never ? 'never checked in' : p.days === 0 ? 'checked in today' : `${p.days}d ago`}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            {days.map(([label, sub, tone, value, set]) => (
              <div key={label} className={s.row}>
                <div className={s.lab}>
                  <b>
                    {tone && <i className={`${s.dot} ${s[tone]}`} />}
                    {label}
                  </b>
                  <small>{sub}</small>
                </div>
                <div className={s.ctl}>
                  <div className={s.step}>
                    <button type="button" aria-label={`${label}: one day less`} disabled={value <= 1} onClick={() => { set(Math.max(1, value - 1)); setDirty(true); setSaved(false) }}>
                      −
                    </button>
                    <input type="number" min={1} required aria-label={`${label}, days`} value={value} onChange={e => set(Number(e.target.value))} />
                    <button type="button" aria-label={`${label}: one day more`} onClick={() => { set(value + 1); setDirty(true); setSaved(false) }}>
                      +
                    </button>
                  </div>
                  <span className={s.unit}>days</span>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className={s.sec} style={{ borderBottom: 0 }}>
          <header>
            <h2>Escalation</h2>
            <p>Which missed check-in stages raise an alert.</p>
          </header>
          <div>
            {escalations.map(([label, sub, on, set]) => (
              <div key={label} className={s.row}>
                <div className={s.lab}>
                  <b>{label}</b>
                  <small>{sub}</small>
                </div>
                <label className={s.sw}>
                  <input type="checkbox" aria-label={`${label} escalation`} checked={on} onChange={e => set(e.target.checked)} />
                  <span />
                </label>
              </div>
            ))}
          </div>
        </section>

        <div className={s.dock}>
          <div className={s.dockIn}>
            <span role="status" className={`${error ? 'bad' : ''} ${dirty && !saved && !error ? s.dirty : ''}`}>
              {status}
            </span>
            <button type="submit" className="b main" disabled={saving || !dirty}>
              {saving ? 'Saving…' : 'Save settings'}
            </button>
          </div>
        </div>
      </form>
    </div>
  )
}
