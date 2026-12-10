'use client'

import { useState } from 'react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import { enablePush } from '../../../../lib/push'
import s from '../../reports/screens.module.css'

const TIMEZONES =
  typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : ['UTC', 'America/New_York', 'Europe/London']

type Props = {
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
  const days = [
    ['Yellow after', 'No check-in for this long.', absenceWarningDays, setAbsenceWarningDays],
    ['Red after', 'No check-in for this long.', absenceCriticalDays, setAbsenceCriticalDays],
    ['Weight stuck after', 'Weight unchanged over this window.', weightStagnationDays, setWeightStagnationDays],
  ] as const
  const escalations = [
    ['24 hours', 'First missed check-in.', escalation24h, setEscalation24h],
    ['48 hours', 'Second missed check-in.', escalation48h, setEscalation48h],
    ['72 hours', 'Third missed check-in. Urgent.', escalation72h, setEscalation72h],
  ] as const

  return (
    <div className={`screen ${s.page}`}>
      <form
        onSubmit={handleSave}
        onChange={() => {
          setDirty(true)
          setSaved(false)
        }}
      >
        <h2 className={s.section}>Workspace</h2>
        <div className={s.set}>
          <b>Workspace name</b>
          <input className={s.field} required minLength={2} maxLength={50} aria-label="Workspace name" value={workspaceName} onChange={e => setWorkspaceName(e.target.value)} />
        </div>
        <div className={s.set}>
          <b>Timezone</b>
          <select className={s.field} aria-label="Timezone" value={timezone} onChange={e => setTimezone(e.target.value)}>
            {zones.map(tz => (
              <option key={tz} value={tz}>
                {tz}
              </option>
            ))}
          </select>
        </div>
        <div className={s.set}>
          <b>Your account</b>
          <span>
            {initial.coachName}, {initial.coachEmail}
          </span>
          <small>Contact support to change these.</small>
        </div>
        <div className={s.set}>
          <b>Notifications on this device</b>
          <button type="button" className="b" disabled={pushBusy} onClick={handleEnablePush}>
            {pushBusy ? 'Enabling…' : 'Enable notifications'}
          </button>
          <small role="status">{pushMsg ?? 'When a client messages you. On iPhone, add this site to your Home Screen first.'}</small>
        </div>

        <h2 className={s.section}>Client health</h2>
        {days.map(([label, sub, value, set]) => (
          <div key={label} className={s.set}>
            <b>{label}</b>
            <span>
              <input className={s.field} style={{ width: 80 }} type="number" min={1} required aria-label={`${label}, days`} value={value} onChange={e => set(Number(e.target.value))} /> days
            </span>
            <small>{sub}</small>
          </div>
        ))}

        <h2 className={s.section}>Escalation</h2>
        {escalations.map(([label, sub, on, set]) => (
          <div key={label} className={s.set}>
            <b>{label}</b>
            <label>
              <input type="checkbox" className={s.check} aria-label={`${label} escalation`} checked={on} onChange={e => set(e.target.checked)} />
            </label>
            <small>{sub}</small>
          </div>
        ))}

        <div className={s.save}>
          <button type="submit" className="b main" disabled={saving}>
            {saving ? 'Saving…' : 'Save settings'}
          </button>
          <span role="status" className={error ? 'bad' : undefined}>
            {error ?? (saved ? 'Saved' : dirty ? 'Unsaved changes' : '')}
          </span>
        </div>
      </form>
    </div>
  )
}
