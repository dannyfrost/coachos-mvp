'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import PlanEditor from './PlanEditor'
import { PlanFile } from '../../../../lib/dayMenus'
import { uploadPlanFile } from '../../../../lib/planFiles'
import { contentFile, contentObject, contentToText, listPlans, shortDate } from '../_lib/plans'
import styles from './plans.module.css'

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
    <span className={styles.file}>
      {file && (
        <button type="button" className={`cut ${styles.link}`} onClick={handleDownload} disabled={downloading} title={file.filename}>
          {downloading ? 'Opening…' : file.filename}
        </button>
      )}
      {canUpload && (
        <label className={`b tap ${styles.pick}`}>
          <input type="file" accept={UPLOAD_ACCEPT} onChange={handleFileSelect} disabled={uploading} />
          {uploading ? 'Uploading…' : file ? 'Replace' : 'Attach file'}
        </label>
      )}
      {!file && !canUpload && <span className="mute">None</span>}
      {error && <span role="alert" className={styles.err}>{error}</span>}
    </span>
  )
}

function AssignInline({
  plan,
  clients,
  onClose,
  onAssigned,
}: {
  plan: PlanRow
  clients: ActiveClientOption[]
  onClose: () => void
  onAssigned: () => void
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
    onAssigned()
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
    onAssigned()
  }

  const name = clients.find(c => c.id === clientId)?.full_name

  if (done) {
    return (
      <>
        <span role="status" className={styles.ok}>Assigned to {name}.</span>
        <button type="button" className="b" onClick={onClose}>Done</button>
      </>
    )
  }
  return (
    <>
      {needsReplace ? (
        <>
          <span className={styles.warn}>{name} has an active {plan.type} plan.</span>
          <button type="button" className="b" onClick={doReplace} disabled={loading}>{loading ? 'Replacing…' : 'Replace'}</button>
        </>
      ) : (
        <>
          <select aria-label="Client" autoFocus value={clientId} onChange={e => setClientId(e.target.value)}>
            {clients.map(c => (
              <option key={c.id} value={c.id}>
                {c.full_name}
              </option>
            ))}
          </select>
          <button type="button" className="b" onClick={doAssign} disabled={!clientId || loading}>{loading ? 'Assigning…' : 'Assign'}</button>
        </>
      )}
      <button type="button" className="b" onClick={onClose}>Cancel</button>
      {error && <span role="alert" className={styles.err}>{error}</span>}
    </>
  )
}

const TABS = [
  ['all', 'All'],
  ['meal', 'Meal'],
  ['workout', 'Workout'],
] as const

export default function PlansClient({
  plans: initialPlans,
  activeClients,
  isCoach,
}: {
  plans: PlanRow[]
  activeClients: ActiveClientOption[]
  isCoach: boolean
}) {
  const router = useRouter()
  const [plans, setPlans] = useState(initialPlans)
  const [typeFilter, setTypeFilter] = useState<'all' | PlanType>('all')
  const [showArchived, setShowArchived] = useState(false)
  const [formPlan, setFormPlan] = useState<PlanRow | null | undefined>(undefined)
  const [assigningId, setAssigningId] = useState<string | null>(null)
  const [archiveError, setArchiveError] = useState<string | null>(null)

  // A refresh after assigning brings the true "in use" state of every plan.
  useEffect(() => setPlans(initialPlans), [initialPlans])

  const { rows, counts } = listPlans(plans, typeFilter, showArchived)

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

  if (formPlan !== undefined) {
    return <PlanEditor initial={formPlan} onClose={() => setFormPlan(undefined)} onSaved={handleSaved} />
  }

  return (
    <div className={`screen ${styles.screen}`}>
      <div className="bar">
        <div className="qtabs">
          {TABS.map(([key, label]) => (
            <button key={key} type="button" aria-pressed={typeFilter === key} onClick={() => setTypeFilter(key)}>
              {label}
              <sup>{counts[key]}</sup>
            </button>
          ))}
        </div>
        <div className={styles.right}>
          <label className={styles.check}>
            <input type="checkbox" checked={showArchived} onChange={e => setShowArchived(e.target.checked)} />
            Show archived
          </label>
          {isCoach && (
            <button type="button" className="b main" onClick={() => setFormPlan(null)}>New plan</button>
          )}
        </div>
      </div>

      {archiveError && <div role="alert" className={`bad ${styles.note}`}>{archiveError}</div>}

      {rows.length === 0 ? (
        <div className="empty">{typeFilter === 'all' ? 'No plans yet.' : `No ${typeFilter} plans.`}</div>
      ) : (
        <>
          <div className={`r cols ${styles.row} ${styles.head}`}>
            <span>Title</span>
            <span>Type</span>
            <span>Updated</span>
            <span>File</span>
            <span>Assigned</span>
            <span />
          </div>
          {rows.map(p => (
            <div key={p.id} className={`r ${styles.row}`}>
              <span className={styles.title}>
                {p.title}
                {p.is_template && <span className={styles.tpl}>Template</span>}
              </span>
              <span>{p.type === 'meal' ? 'Meal' : 'Workout'}</span>
              <span>{shortDate(p.updated_at)}</span>
              <FileControls plan={p} canUpload={isCoach && p.status === 'active'} onUpdated={content => handleFileUpdated(p.id, content)} />
              <span className={p.hasActiveAssignments ? undefined : 'mute'}>{p.hasActiveAssignments ? 'In use' : 'Not in use'}</span>
              <span className={styles.acts}>
                {p.status !== 'active' ? (
                  <span className="mute">Archived</span>
                ) : assigningId === p.id ? (
                  <AssignInline
                    plan={p}
                    clients={activeClients}
                    onClose={() => setAssigningId(null)}
                    onAssigned={() => {
                      setPlans(prev => prev.map(x => (x.id === p.id ? { ...x, hasActiveAssignments: true } : x)))
                      router.refresh()
                    }}
                  />
                ) : (
                  <>
                    <button type="button" className="b" onClick={() => setAssigningId(p.id)} disabled={activeClients.length === 0}>Assign</button>
                    {isCoach && <button type="button" className="b" onClick={() => setFormPlan(p)}>Edit</button>}
                    {isCoach && <button type="button" className="b" onClick={() => handleArchive(p)}>Archive</button>}
                  </>
                )}
              </span>
            </div>
          ))}
        </>
      )}
    </div>
  )
}
