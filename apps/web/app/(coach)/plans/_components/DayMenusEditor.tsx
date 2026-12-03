'use client'

import { useEffect, useState } from 'react'
import { Btn, FieldLabel, T, inputStyle } from '../../../../lib/design-system'
import { DayDraft, MENU_SLOTS, ReadDay, addReadDays, nextDayName } from '../../../../lib/dayMenus'
import { readMenuFile, warmReader } from '../../../../lib/readMenuFile'

export default function DayMenusEditor({
  days,
  onChange,
  onBusy,
}: {
  days: DayDraft[]
  onChange: (days: DayDraft[]) => void
  onBusy: (busy: boolean) => void
}) {
  const [status, setStatus] = useState('')
  const [errors, setErrors] = useState<string[]>([])
  useEffect(() => {
    warmReader().catch(() => {}) // a real failure is reported when a file is read
  }, [])

  async function readFiles(e: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }))
    e.target.value = ''
    if (!files.length) return
    onBusy(true)
    setErrors([])
    let done = 0
    setStatus(`Reading 0 of ${files.length}…`)
    const results = await Promise.allSettled(
      files.map(async file => {
        try {
          return await readMenuFile(file)
        } finally {
          setStatus(`Reading ${++done} of ${files.length}…`)
        }
      }),
    )
    let all = days
    const failed: string[] = []
    results.forEach((r, i) => {
      if (r.status === 'fulfilled') all = addReadDays(all, r.value, files[i])
      else failed.push(`${files[i].name}: ${r.reason instanceof Error ? r.reason.message : 'Could not read this file.'}`)
    })
    onChange(all)
    setStatus('')
    setErrors(failed)
    onBusy(false)
  }
  const update = (i: number, next: DayDraft) => onChange(days.map((d, j) => (j === i ? next : d)))

  return (
    <div style={{ marginBottom: 12 }}>
      <FieldLabel>Day menus — upload the plan and check what was read before saving</FieldLabel>
      <label style={{ display: 'block', border: `1px dashed ${T.primary}`, borderRadius: 8, padding: 14, marginBottom: 8, textAlign: 'center', fontSize: 13, fontWeight: 600, color: T.primary, cursor: status ? 'wait' : 'pointer' }}>
        <input type="file" multiple accept="application/pdf,image/jpeg,image/png" onChange={readFiles} disabled={!!status} style={{ display: 'none' }} />
        {status || 'Upload menu images or PDF'}
      </label>
      {errors.map(m => (
        <p key={m} style={{ color: T.red, fontSize: 12, margin: '0 0 8px' }}>{m}</p>
      ))}
      {days.map((day, i) => (
        <details key={i} open={!!day.unclear?.length || days.length === 1} style={{ border: `1px solid ${T.border}`, borderRadius: 8, padding: 10, marginBottom: 8 }}>
          <summary style={{ cursor: 'pointer', fontSize: 13, fontWeight: 600, color: T.onSurface }}>
            {day.name || 'Unnamed day'}
            <span style={{ fontWeight: 400, color: T.muted }}>
              {' '}· {MENU_SLOTS.map(s => day.slots[s.key]?.replace(/\n/g, ', ')).filter(Boolean).join(' | ').slice(0, 70)}
            </span>
          </summary>
          {!!day.unclear?.length && <p style={{ color: T.amber, fontSize: 12, margin: '8px 0 0' }}>Check: {day.unclear.join('; ')}</p>}
          {(day.source || day.file) && <p style={{ color: T.muted, fontSize: 12, margin: '8px 0 0' }}>Original: {day.source?.name ?? day.file?.filename}</p>}
          <input
            aria-label="Day menu name"
            value={day.name}
            onChange={e => update(i, { ...day, name: e.target.value })}
            style={{ ...inputStyle, margin: '10px 0' }}
          />
          {MENU_SLOTS.map(s => (
            <label key={s.key} style={{ display: 'block', marginBottom: 8, fontSize: 12, fontWeight: 600, color: T.onSurfaceVar }}>
              {s.label}
              <textarea
                rows={3}
                value={day.slots[s.key] ?? ''}
                onChange={e => update(i, { ...day, slots: { ...day.slots, [s.key]: e.target.value } })}
                style={{ ...inputStyle, resize: 'vertical', marginTop: 4 }}
              />
            </label>
          ))}
          <div style={{ display: 'flex', gap: 6 }}>
            <Btn small variant="secondary" onClick={() => onChange([...days, { name: nextDayName(days), slots: { ...day.slots } }])}>
              Duplicate
            </Btn>
            <Btn small variant="danger" onClick={() => onChange(days.filter((_, j) => j !== i))}>
              Remove
            </Btn>
          </div>
        </details>
      ))}
      <Btn small variant="secondary" onClick={() => onChange([...days, { name: nextDayName(days), slots: {} }])}>
        + Add day
      </Btn>
    </div>
  )
}
