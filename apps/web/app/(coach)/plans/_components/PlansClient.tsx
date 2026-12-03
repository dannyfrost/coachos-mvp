'use client'

import { useState } from 'react'
import { Paperclip } from 'lucide-react'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import { T, font, Card, Badge, StatusWord, Btn, FieldLabel, inputStyle } from '../../../../lib/design-system'

import DayMenusEditor from './DayMenusEditor'
import { PlanFile, fromDrafts, toDrafts } from '../../../../lib/dayMenus'
import { uploadPlanFile } from '../../../../lib/planFiles'

type PlanType = 'meal' | 'workout'
type PlanStatus = 'active' | 'archived'

export type PlanRow = {
  id: string
  title: string
  type: PlanType
  status: PlanStatus
  is_template: boolean
  created_at: string
  updated_at: string
  content: unknown
  hasActiveAssignments: boolean
}

export type ActiveClientOption = { id: string; full_name: string }

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
}

/** Existing content keys, so saving one part of a plan never drops the others. */
function contentObject(content: unknown): Record<string, unknown> {
  return content != null && typeof content === 'object' ? (content as Record<string, unknown>) : {}
}

function contentToText(content: unknown): string {
  if (content == null) return ''
  if (typeof content === 'object' && content !== null && 'body' in (content as Record<string, unknown>)) {
    const body = (content as Record<string, unknown>).body
    return typeof body === 'string' ? body : ''
  }
  return typeof content === 'string' ? content : ''
}

type MealBudget = { cap: number; breakfast: number; lunch: number; dinner: number; snack: number }

function contentMealBudget(content: unknown): MealBudget | null {
  if (content == null || typeof content !== 'object') return null
  const mb = (content as Record<string, unknown>).mealBudget
  if (mb == null || typeof mb !== 'object') return null
  const m = mb as Record<string, unknown>
  const nums = [m.cap, m.breakfast, m.lunch, m.dinner, m.snack]
  if (!nums.every(n => typeof n === 'number' && Number.isFinite(n))) return null
  return {
    cap: m.cap as number,
    breakfast: m.breakfast as number,
    lunch: m.lunch as number,
    dinner: m.dinner as number,
    snack: m.snack as number,
  }
}

function contentFile(content: unknown): PlanFile | null {
  if (content == null || typeof content !== 'object') return null
  const file = (content as Record<string, unknown>).file
  if (file == null || typeof file !== 'object') return null
  const f = file as Record<string, unknown>
  if (typeof f.path !== 'string' || typeof f.filename !== 'string') return null
  return { path: f.path, filename: f.filename, content_type: String(f.content_type ?? ''), size: Number(f.size ?? 0) }
}

const UPLOAD_ACCEPT = 'application/pdf,image/jpeg,image/png'
const UPLOAD_MAX_BYTES = 10_485_760

function FileControls({ plan, canUpload, onUpdated }: { plan: PlanRow; canUpload: boolean; onUpdated: (content: unknown) => void }) {
  const [uploading, setUploading] = useState(false)
  const [downloading, setDownloading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const file = contentFile(plan.content)

  async function handleFileSelect(e: React.ChangeEvent<HTMLInputElement>) {
    const selected = e.target.files?.[0]
    e.target.value = ''
    if (!selected) return

    if (!['application/pdf', 'image/jpeg', 'image/png'].includes(selected.type)) {
      setError('File must be a PDF, JPEG, or PNG.')
      return
    }
    if (selected.size > UPLOAD_MAX_BYTES) {
      setError('File must be 10MB or smaller.')
      return
    }

    setUploading(true)
    setError(null)
    let newFile: PlanFile
    try {
      newFile = await uploadPlanFile(plan.id, selected)
    } catch (err) {
      setUploading(false)
      setError(err instanceof Error ? err.message : 'Upload failed. Try again.')
      return
    }

    const supabase = createSupabaseBrowserClient()
    const existingBody = contentToText(plan.content)
    const newContent = { ...contentObject(plan.content), body: existingBody, file: newFile }

    const { error: updateError } = await supabase.from('plans').update({ content: newContent }).eq('id', plan.id)
    setUploading(false)
    if (updateError) {
      setError('File uploaded but could not be linked to the plan.')
      return
    }
    onUpdated(newContent)
  }

  async function handleDownload() {
    setDownloading(true)
    setError(null)
    const supabase = createSupabaseBrowserClient()
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const token = session?.access_token
    if (!token) {
      setDownloading(false)
      setError('Session expired. Refresh and try again.')
      return
    }

    const res = await fetch('/api/plans/download-url', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ plan_id: plan.id }),
    })
    setDownloading(false)
    if (!res.ok) {
      const json = await res.json().catch(() => ({}))
      setError(json.error ?? 'Could not open file.')
      return
    }
    const { signed_url } = (await res.json()) as { signed_url: string }
    window.open(signed_url, '_blank')
  }

  return (
    <div>
      <div className="rt-extra" style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
        {file && (
          <Btn small variant="ghost" onClick={handleDownload} disabled={downloading} pending={downloading}>
            {downloading ? (
              '...'
            ) : (
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <Paperclip size={13} aria-hidden />
                {file.filename}
              </span>
            )}
          </Btn>
        )}
        {canUpload && (
          <label style={{ display: 'inline-block' }}>
            <input type="file" accept={UPLOAD_ACCEPT} onChange={handleFileSelect} disabled={uploading} style={{ display: 'none' }} />
            <span
              className="tap"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                padding: '5px 12px',
                borderRadius: 8,
                background: T.surfaceHigh,
                color: T.primary,
                fontSize: 12,
                fontWeight: 600,
                cursor: uploading ? 'not-allowed' : 'pointer',
                opacity: uploading ? 0.5 : 1,
              }}
            >
              {uploading ? 'Uploading…' : file ? 'Replace' : '+ Attach File'}
            </span>
          </label>
        )}
        {!file && !canUpload && <span style={{ fontSize: 12, color: T.muted }}>No file attached</span>}
      </div>
      {error && <p style={{ color: T.red, fontSize: 11, margin: '4px 0 0' }}>{error}</p>}
    </div>
  )
}

function PlanFormModal({
  initial,
  onClose,
  onSaved,
}: {
  initial: PlanRow | null
  onClose: () => void
  onSaved: (plan: PlanRow) => void
}) {
  const [title, setTitle] = useState(initial?.title ?? '')
  const [type, setType] = useState<PlanType>(initial?.type ?? 'meal')
  const [body, setBody] = useState(contentToText(initial?.content))
  const [isTemplate, setIsTemplate] = useState(initial?.is_template ?? false)
  const [saving, setSaving] = useState(false)
  const [days, setDays] = useState(() => toDrafts(initial?.content))
  const [reading, setReading] = useState(false)
  const [planId, setPlanId] = useState(initial?.id)
  const [error, setError] = useState<string | null>(null)

  const existingMealBudget = contentMealBudget(initial?.content)
  const [mbCap, setMbCap] = useState(existingMealBudget ? String(existingMealBudget.cap) : '')
  const [mbBreakfast, setMbBreakfast] = useState(existingMealBudget ? String(existingMealBudget.breakfast) : '')
  const [mbLunch, setMbLunch] = useState(existingMealBudget ? String(existingMealBudget.lunch) : '')
  const [mbDinner, setMbDinner] = useState(existingMealBudget ? String(existingMealBudget.dinner) : '')
  const [mbSnack, setMbSnack] = useState(existingMealBudget ? String(existingMealBudget.snack) : '')

  // Meal budget is all-or-nothing: only written to content when every field
  // is filled in, so a half-filled form can't ship a broken partial budget.
  // Leaving all five blank omits mealBudget entirely — the client app falls
  // back to its own defaults, same as any plan created before this existed.
  function buildMealBudget(): MealBudget | null {
    const raw = [mbCap, mbBreakfast, mbLunch, mbDinner, mbSnack]
    if (raw.every(v => v.trim() === '')) return null
    const nums = raw.map(v => Number(v))
    if (nums.some(n => !Number.isFinite(n) || n <= 0)) return null
    return { cap: nums[0], breakfast: nums[1], lunch: nums[2], dinner: nums[3], snack: nums[4] }
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setError(null)

    const raw = [mbCap, mbBreakfast, mbLunch, mbDinner, mbSnack]
    const somefilled = raw.some(v => v.trim() !== '')
    const allFilled = raw.every(v => v.trim() !== '')
    if (somefilled && !allFilled) {
      setError('Fill in all five meal-budget fields, or leave them all blank to use the default.')
      return
    }
    const mealBudget = buildMealBudget()
    if (somefilled && !mealBudget) {
      setError('Meal-budget values must be positive numbers.')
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
    <div className="modal-backdrop" style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.4)', padding: 16 }}>
      <div className="modal-panel" style={{ background: T.white, borderRadius: 8, width: '100%', maxWidth: 480, padding: 24 }}>
        <h2 style={{ margin: '0 0 16px', fontFamily: font.heading, fontWeight: 800, fontSize: 18, color: T.onSurface }}>
          {initial ? 'Edit Plan' : 'Create Plan'}
        </h2>
        <form onSubmit={handleSubmit}>
          <div style={{ marginBottom: 12 }}>
            <FieldLabel>Title</FieldLabel>
            <input type="text" required value={title} onChange={e => setTitle(e.target.value)} style={inputStyle} />
          </div>
          <div style={{ marginBottom: 12 }}>
            <FieldLabel>Type</FieldLabel>
            <select value={type} onChange={e => setType(e.target.value as PlanType)} style={inputStyle}>
              <option value="meal">Meal</option>
              <option value="workout">Workout</option>
            </select>
          </div>
          <div style={{ marginBottom: 12 }}>
            <FieldLabel>Content</FieldLabel>
            <textarea
              value={body}
              onChange={e => setBody(e.target.value)}
              rows={8}
              placeholder="Plan details..."
              style={{ ...inputStyle, resize: 'vertical', minHeight: 140 }}
            />
          </div>
          {type === 'meal' && (
            <div style={{ marginBottom: 12 }}>
              <FieldLabel>Meal Budget (optional — blank uses the app default)</FieldLabel>
              <div style={{ display: 'flex', gap: 8, marginBottom: 6 }}>
                <input
                  type="number"
                  min={1}
                  placeholder="Daily cap (kcal)"
                  value={mbCap}
                  onChange={e => setMbCap(e.target.value)}
                  style={{ ...inputStyle, flex: 1 }}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(90px, 1fr))', gap: 8 }}>
                <input
                  type="number"
                  min={1}
                  placeholder="Breakfast"
                  value={mbBreakfast}
                  onChange={e => setMbBreakfast(e.target.value)}
                  style={{ ...inputStyle, flex: 1 }}
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Lunch"
                  value={mbLunch}
                  onChange={e => setMbLunch(e.target.value)}
                  style={{ ...inputStyle, flex: 1 }}
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Dinner"
                  value={mbDinner}
                  onChange={e => setMbDinner(e.target.value)}
                  style={{ ...inputStyle, flex: 1 }}
                />
                <input
                  type="number"
                  min={1}
                  placeholder="Snack"
                  value={mbSnack}
                  onChange={e => setMbSnack(e.target.value)}
                  style={{ ...inputStyle, flex: 1 }}
                />
              </div>
            </div>
          )}
          {type === 'meal' && <DayMenusEditor days={days} onChange={setDays} onBusy={setReading} />}
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 16, fontSize: 13, color: T.onSurfaceVar, cursor: 'pointer' }}>
            <input type="checkbox" checked={isTemplate} onChange={e => setIsTemplate(e.target.checked)} />
            Mark as reusable template
          </label>
          {error && <p style={{ color: T.red, fontSize: 13, marginBottom: 12 }}>{error}</p>}
          <div style={{ display: 'flex', gap: 8 }}>
            <Btn type="submit" disabled={saving || reading} pending={saving} style={{ flex: 1 }}>
              {saving ? 'Saving…' : 'Save'}
            </Btn>
            <Btn variant="secondary" onClick={onClose} style={{ flex: 1 }}>
              Cancel
            </Btn>
          </div>
        </form>
      </div>
    </div>
  )
}

function AssignModal({
  plan,
  clients,
  onClose,
}: {
  plan: PlanRow
  clients: ActiveClientOption[]
  onClose: () => void
}) {
  const [clientId, setClientId] = useState(clients[0]?.id ?? '')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [needsReplace, setNeedsReplace] = useState(false)
  const [done, setDone] = useState(false)

  async function doAssign() {
    setLoading(true)
    setError(null)
    const supabase = createSupabaseBrowserClient()
    const { error: assignError } = await supabase.rpc('assign_plan', { p_client_id: clientId, p_plan_id: plan.id })
    setLoading(false)
    if (assignError) {
      if (assignError.message.includes('already has an active')) {
        setNeedsReplace(true)
      } else {
        setError(assignError.message)
      }
      return
    }
    setDone(true)
  }

  async function doReplace() {
    setLoading(true)
    setError(null)
    const supabase = createSupabaseBrowserClient()
    const { error: replaceError } = await supabase.rpc('replace_active_plan', {
      p_client_id: clientId,
      p_plan_type: plan.type,
      p_new_plan_id: plan.id,
    })
    setLoading(false)
    if (replaceError) {
      setError(replaceError.message)
      return
    }
    setDone(true)
  }

  return (
    <div className="modal-backdrop" style={{ position: 'fixed', inset: 0, zIndex: 50, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.4)', padding: 16 }}>
      <div className="modal-panel" style={{ background: T.white, borderRadius: 8, width: '100%', maxWidth: 400, padding: 24 }}>
        <h2 style={{ margin: '0 0 6px', fontFamily: font.heading, fontWeight: 800, fontSize: 18, color: T.onSurface }}>Assign Plan</h2>
        <p style={{ margin: '0 0 16px', fontSize: 13, color: T.muted }}>{plan.title}</p>

        {done ? (
          <>
            <p style={{ fontSize: 13, color: T.success, fontWeight: 600, marginBottom: 16 }}>Plan assigned successfully.</p>
            <Btn full variant="secondary" onClick={onClose}>
              Done
            </Btn>
          </>
        ) : needsReplace ? (
          <>
            <p style={{ fontSize: 13, color: T.amber, marginBottom: 16 }}>
              This client already has an active {plan.type} plan. Replace it with this one?
            </p>
            {error && <p style={{ color: T.red, fontSize: 13, marginBottom: 12 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn onClick={doReplace} disabled={loading} pending={loading} style={{ flex: 1 }}>
                {loading ? 'Replacing…' : 'Replace'}
              </Btn>
              <Btn variant="secondary" onClick={onClose} style={{ flex: 1 }}>
                Cancel
              </Btn>
            </div>
          </>
        ) : (
          <>
            <div style={{ marginBottom: 16 }}>
              <FieldLabel>Client</FieldLabel>
              <select value={clientId} onChange={e => setClientId(e.target.value)} style={inputStyle}>
                {clients.map(c => (
                  <option key={c.id} value={c.id}>
                    {c.full_name}
                  </option>
                ))}
              </select>
            </div>
            {error && <p style={{ color: T.red, fontSize: 13, marginBottom: 12 }}>{error}</p>}
            <div style={{ display: 'flex', gap: 8 }}>
              <Btn onClick={doAssign} disabled={!clientId} pending={loading} style={{ flex: 1 }}>
                {loading ? 'Assigning…' : 'Assign'}
              </Btn>
              <Btn variant="secondary" onClick={onClose} style={{ flex: 1 }}>
                Cancel
              </Btn>
            </div>
          </>
        )}
      </div>
    </div>
  )
}

export default function PlansClient({
  plans: initialPlans,
  activeClients,
  isCoach,
}: {
  plans: PlanRow[]
  activeClients: ActiveClientOption[]
  isCoach: boolean
}) {
  const [plans, setPlans] = useState(initialPlans)
  const [typeFilter, setTypeFilter] = useState<'all' | PlanType>('all')
  const [showArchived, setShowArchived] = useState(false)
  const [formPlan, setFormPlan] = useState<PlanRow | null | undefined>(undefined)
  const [assignPlan, setAssignPlan] = useState<PlanRow | null>(null)
  const [archiveError, setArchiveError] = useState<string | null>(null)

  const filtered = plans.filter(p => {
    if (!showArchived && p.status === 'archived') return false
    if (typeFilter !== 'all' && p.type !== typeFilter) return false
    return true
  })

  function handleSaved(plan: PlanRow) {
    setPlans(prev => {
      const exists = prev.some(p => p.id === plan.id)
      return exists ? prev.map(p => (p.id === plan.id ? plan : p)) : [plan, ...prev]
    })
    setFormPlan(undefined)
  }

  async function handleArchive(plan: PlanRow) {
    setArchiveError(null)
    if (plan.hasActiveAssignments) {
      setArchiveError(`Cannot archive "${plan.title}" — it has active client assignments.`)
      return
    }
    const supabase = createSupabaseBrowserClient()
    const { error } = await supabase.from('plans').update({ status: 'archived' }).eq('id', plan.id)
    if (error) {
      setArchiveError(error.message)
      return
    }
    setPlans(prev => prev.map(p => (p.id === plan.id ? { ...p, status: 'archived' } : p)))
  }

  function handleFileUpdated(planId: string, content: unknown) {
    setPlans(prev => prev.map(p => (p.id === planId ? { ...p, content } : p)))
  }

  const selectStyle: React.CSSProperties = {
    padding: '8px 14px',
    borderRadius: 8,
    border: 'none',
    cursor: 'pointer',
    fontFamily: font.body,
    fontSize: 12,
    fontWeight: 600,
    background: T.white,
    color: T.onSurfaceVar,
  }

  return (
    <div className="page-pad">
      <div style={{ display: 'flex', gap: 10, marginBottom: 20, alignItems: 'center', flexWrap: 'wrap' }}>
        <select value={typeFilter} onChange={e => setTypeFilter(e.target.value as 'all' | PlanType)} style={selectStyle}>
          <option value="all">All types</option>
          <option value="meal">Meal</option>
          <option value="workout">Workout</option>
        </select>
        <button
          onClick={() => setShowArchived(v => !v)}
          style={{
            ...selectStyle,
            background: showArchived ? T.primary : T.white,
            color: showArchived ? '#fff' : T.onSurfaceVar,
          }}
        >
          {showArchived ? 'Showing archived' : 'Active only'}
        </button>
        {isCoach && (
          <Btn onClick={() => setFormPlan(null)} style={{ marginLeft: 'auto' }}>
            + New Plan
          </Btn>
        )}
      </div>

      {archiveError && (
        <div style={{ background: T.redBg, color: T.red, padding: '10px 14px', borderRadius: 8, marginBottom: 16, fontSize: 13, fontWeight: 600 }}>
          {archiveError}
        </div>
      )}

      {filtered.length === 0 ? (
        <Card style={{ textAlign: 'center', color: T.muted, fontSize: 13, padding: '40px 24px' }}>No plans yet.</Card>
      ) : (
        <Card style={{ padding: 0, overflow: 'hidden' }}>
         <div className="table-scroll">
          <div
            className="rt-head"
            style={{
              display: 'grid',
              gridTemplateColumns: '2fr 90px 90px 90px 1fr 1fr',
              minWidth: 640,
              padding: '10px 20px',
              background: T.surfaceLow,
              borderBottom: `1px solid ${T.border}`,
            }}
          >
            {['Title', 'Type', 'Status', 'Template', 'Updated', 'Actions'].map(h => (
              <span key={h} style={{ fontSize: 11, fontWeight: 600, color: T.muted }}>
                {h}
              </span>
            ))}
          </div>
          {filtered.map((p, i) => (
            <div key={p.id} className="rt-wrap" style={{ borderBottom: i < filtered.length - 1 ? `1px solid ${T.border}` : 'none', minWidth: 640 }}>
              <div
                className="rt-row"
                style={{
                  display: 'grid',
                  gridTemplateColumns: '2fr 90px 90px 90px 1fr 1fr',
                  padding: '13px 20px 6px',
                  alignItems: 'center',
                }}
              >
                <span style={{ fontWeight: 600, fontSize: 14, color: T.onSurface }}>{p.title}</span>
                <div data-label="Type">
                  <Badge status={p.type} small labelOverride={p.type === 'meal' ? 'Meal' : 'Workout'} />
                </div>
                <div data-label="Status">
                  <StatusWord status={p.status} labelOverride={p.status === 'archived' ? 'Archived' : undefined} />
                </div>
                <div data-label="Template" style={{ fontSize: 13, color: T.muted }}>{p.is_template ? 'Yes' : 'No'}</div>
                <div data-label="Updated" style={{ fontSize: 13, color: T.onSurface }}>{fmtDate(p.updated_at)}</div>
                <div className="rt-actions" style={{ display: 'flex', gap: 6 }}>
                  <Btn small variant="secondary" onClick={() => setAssignPlan(p)} disabled={p.status !== 'active' || activeClients.length === 0}>
                    Assign
                  </Btn>
                  {isCoach && p.status === 'active' && (
                    <Btn small variant="secondary" onClick={() => setFormPlan(p)}>
                      Edit
                    </Btn>
                  )}
                  {isCoach && p.status === 'active' && (
                    <Btn small variant="danger" onClick={() => handleArchive(p)}>
                      Archive
                    </Btn>
                  )}
                </div>
              </div>
              <div style={{ padding: '0 20px 13px' }}>
                <FileControls plan={p} canUpload={isCoach && p.status === 'active'} onUpdated={content => handleFileUpdated(p.id, content)} />
              </div>
            </div>
          ))}
         </div>
        </Card>
      )}

      {formPlan !== undefined && <PlanFormModal initial={formPlan} onClose={() => setFormPlan(undefined)} onSaved={handleSaved} />}
      {assignPlan && <AssignModal plan={assignPlan} clients={activeClients} onClose={() => setAssignPlan(null)} />}
    </div>
  )
}
