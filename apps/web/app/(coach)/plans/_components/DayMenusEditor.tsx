'use client'

import { useEffect, useState } from 'react'
import { DayDraft, MENU_SLOTS, addReadDays, nextDayName } from '../../../../lib/dayMenus'
import { readMenuFile, warmReader } from '../../../../lib/readMenuFile'
import styles from './plans.module.css'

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

  const upload = (main: boolean) => (
    <label className={`b tap ${main ? 'main ' : ''}${styles.pick}`}>
      <input type="file" multiple accept="application/pdf,image/jpeg,image/png" onChange={readFiles} disabled={!!status} />
      {status || 'Upload images or PDF'}
    </label>
  )

  return (
    <div className={styles.days}>
      <div className={styles.daysHead}>
        <span>Day menus. Check what was read before saving.</span>
        {days.length > 0 && upload(false)}
        <button type="button" className="b" onClick={() => onChange([...days, { name: nextDayName(days), slots: {} }])}>
          Add day
        </button>
      </div>
      {errors.map(m => (
        <div key={m} role="alert" className={`${styles.err} ${styles.dayErr}`}>{m}</div>
      ))}
      {days.length === 0 ? (
        <div className={styles.drop}>
          <strong>Start from your menu images or PDF</strong>
          They are read into the grid, one row per day. Or use Add day to type them.
          {upload(true)}
        </div>
      ) : (
        <div className={`${styles.day} ${styles.dayCols}`} aria-hidden="true">
          <span>Day</span>
          {MENU_SLOTS.map(s => <span key={s.key}>{s.label}</span>)}
          <span />
        </div>
      )}
      {days.map((day, i) => {
        const original = day.source?.name ?? day.file?.filename
        return (
          <div key={i} className={styles.day}>
            <input aria-label="Day menu name" className={styles.field} value={day.name} onChange={e => update(i, { ...day, name: e.target.value })} />
            {MENU_SLOTS.map(s => (
              <label key={s.key} className={styles.slot}>
                <span>{s.label}</span>
                <textarea
                  aria-label={`${day.name}, ${s.label}`}
                  rows={3}
                  className={styles.field}
                  value={day.slots[s.key] ?? ''}
                  onChange={e => update(i, { ...day, slots: { ...day.slots, [s.key]: e.target.value } })}
                />
              </label>
            ))}
            <div className={styles.dayActs}>
              <button type="button" className="b" onClick={() => onChange([...days, { name: nextDayName(days), slots: { ...day.slots } }])}>
                Duplicate
              </button>
              <button type="button" className="b" onClick={() => onChange(days.filter((_, j) => j !== i))}>
                Remove
              </button>
            </div>
            {(!!day.unclear?.length || original) && (
              <span className={styles.flag}>
                {!!day.unclear?.length && <span className={styles.warn}>Check: {day.unclear.join('; ')} </span>}
                {original && <>Original: {original}</>}
              </span>
            )}
          </div>
        )
      })}
    </div>
  )
}
