'use client'

import { useEffect, useState } from 'react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import DayMenusEditor from './DayMenusEditor'
import { DayDraft, PlanFile, fromDrafts, toDrafts } from '../../../../lib/dayMenus'
import { uploadPlanFile } from '../../../../lib/planFiles'
import { contentFile, contentMealBudget, contentObject, contentToText, parseMealBudget } from '../_lib/plans'
import type { PlanRow } from './PlansClient'
import styles from './plans.module.css'

const BUDGET_LABELS = ['Day', 'Breakfast', 'Lunch', 'Dinner', 'Snack']

export default function PlanEditor({
  initial,
  onClose,
  onSaved,
}: {
  initial: PlanRow | null
  onClose: () => void
  onSaved: (plan: PlanRow) => void
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [type, setType] = useState<PlanRow['type']>(initial?.type ?? 'meal')
  const [body, setBody] = useState(contentToText(initial?.content))
  const [isTemplate, setIsTemplate] = useState(initial?.is_template ?? false)
  const [saving, setSaving] = useState(false)
  const [days, setDays] = useState(() => toDrafts(initial?.content))
  const [reading, setReading] = useState(false)
  const [planId, setPlanId] = useState(initial?.id)
  const [error, setError] = useState<string | null>(null)
  const [dirty, setDirty] = useState(false)
  const [mb, setMb] = useState(() => {
    const b = contentMealBudget(initial?.content)
    return b ? [b.cap, b.breakfast, b.lunch, b.dinner, b.snack].map(String) : ['', '', '', '', '']
  })

  // The editor leaves the top nav reachable, so warn before unsaved work is lost.
  useEffect(() => {
    if (!dirty) return
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [dirty])

  function changeDays(next: DayDraft[]) {
    setDirty(true)
    setDays(next)
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    const { budget: mealBudget, error: budgetError } = parseMealBudget(mb)
    if (budgetError) {
      setError(budgetError)
      return
    }

    const { menus, error: menuError } = fromDrafts(type === 'meal' ? days : [])
    if (menuError) {
      setError(menuError)
      return
    }
    // Meal budget and day menus are rewritten from the form; every other key is kept.
    const { mealBudget: _budget, dayMenus: _menus, ...kept } = contentObject(initial?.content)
    const newContent: Record<string, unknown> = { ...kept, body, ...(mealBudget ? { mealBudget } : {}), ...(menus.length ? { dayMenus: menus } : {}) }

    setSaving(true)
    const supabase = createSupabaseBrowserClient()
    const fail = (message: string) => {
      setSaving(false)
      setError(message)
    }

    // A new plan needs its id before files can be uploaded; keep it so a retry cannot create a duplicate.
    let id = planId
    if (!id) {
      const {
        data: { user },
      } = await supabase.auth.getUser()
      if (!user) return fail('Session expired. Refresh and try again.')
      const { data, error: insertError } = await supabase
        .from('plans')
        .insert({ coach_id: user.id, title, type, content: newContent as never, is_template: isTemplate })
        .select()
        .single()
      if (insertError || !data) return fail(insertError?.message ?? 'Could not create plan.')
      id = data.id as string
      setPlanId(id)
    }

    // Upload the originals the menus were read from, once each.
    const uploaded = new Map<File, PlanFile>()
    const stored = [...days]
    try {
      for (const [i, day] of stored.entries()) {
        if (type !== 'meal' || !day.source) continue
        const file = uploaded.get(day.source) ?? (await uploadPlanFile(id, day.source))
        uploaded.set(day.source, file)
        stored[i] = { ...day, file, source: undefined }
        setDays([...stored])
      }
    } catch (err) {
      return fail(err instanceof Error ? err.message : 'Upload failed. Try again.')
    }
    if (uploaded.size) {
      newContent.dayMenus = fromDrafts(stored).menus
      // A single original (one PDF or image) also becomes the plan's attachment.
      if (uploaded.size === 1 && !contentFile(newContent)) newContent.file = [...uploaded.values()][0]
    }

    const { data, error: updateError } = await supabase
      .from('plans')
      .update({ title, type, content: newContent as never, is_template: isTemplate, updated_at: new Date().toISOString() })
      .eq('id', id)
      .select()
      .single()

    setSaving(false)
    if (updateError || !data) return setError(updateError?.message ?? 'Could not save plan.')
    onSaved({
      id: data.id,
      title: data.title,
      type: data.type,
      status: data.status,
      is_template: data.is_template,
      created_at: data.created_at,
      updated_at: data.updated_at,
      content: data.content,
      hasActiveAssignments: initial?.hasActiveAssignments ?? false,
    })
  }

  return (
    <form className={`screen ${styles.screen}`} onSubmit={handleSubmit} onChange={() => setDirty(true)}>
      <div className="bar">
        <button type="button" className="b" onClick={onClose}>Back to plans</button>
        <h2 className={`cut ${styles.barTitle}`}>{initial ? initial.title : 'New plan'}</h2>
        <button type="submit" className="b main" disabled={saving || reading}>
          {saving ? 'Saving…' : 'Save plan'}
        </button>
      </div>
      {error && <div role="alert" className={`bad ${styles.note}`}>{error}</div>}
      <div className={`${styles.edit} ${type === 'meal' ? '' : styles.solo}`}>
        <div className={styles.form}>
          <label>
            Title
            <input type="text" required value={title} onChange={e => setTitle(e.target.value)} className={styles.field} />
          </label>
          <label>
            Type
            <select value={type} onChange={e => setType(e.target.value as PlanRow['type'])} className={styles.field}>
              <option value="meal">Meal</option>
              <option value="workout">Workout</option>
            </select>
          </label>
          <label>
            Content
            <textarea value={body} onChange={e => setBody(e.target.value)} rows={8} placeholder="Plan details" className={styles.field} />
          </label>
          {type === 'meal' && (
            <div>
              Meal budget in kcal, blank uses the app default
              <div className={styles.kcal}>
                {BUDGET_LABELS.map((label, i) => (
                  <label key={label}>
                    {label}
                    <input
                      type="number"
                      min={1}
                      value={mb[i]}
                      onChange={e => setMb(mb.map((v, j) => (j === i ? e.target.value : v)))}
                      className={styles.field}
                    />
                  </label>
                ))}
              </div>
            </div>
          )}
          <label className={styles.check}>
            <input type="checkbox" checked={isTemplate} onChange={e => setIsTemplate(e.target.checked)} />
            Reusable template
          </label>
        </div>
        {type === 'meal' && <DayMenusEditor days={days} onChange={changeDays} onBusy={setReading} />}
      </div>
    </form>
  )
}
