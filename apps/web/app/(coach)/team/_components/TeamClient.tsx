'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createSupabaseBrowserClient } from '@coaching/supabase/browser'
import s from '../../reports/screens.module.css'

export type StaffRow = {
  id: string
  userId: string
  fullName: string
  email: string
  roleName: string
  status: 'active' | 'disabled'
  assignedTimezones: string[] | null
  assignedRegions: string[] | null
  assignedClients: { id: string; name: string }[]
}

export type ActiveClientOption = { id: string; full_name: string }

export type RoleRow = {
  id: string
  name: string
  description: string | null
  locked: boolean
  readTeamScope: boolean
  billingManage: boolean
  modifyPlans: boolean
  markPayment: boolean
}

const ROLE_LABEL: Record<string, string> = {
  assistant: 'Assistant',
  senior_assistant: 'Senior Assistant',
  billing_operations: 'Billing Operations',
}

function roleLabel(roleName: string, roles: RoleRow[]): string {
  if (ROLE_LABEL[roleName]) return ROLE_LABEL[roleName]
  const custom = roles.find(r => r.name === roleName)
  return custom?.name ?? roleName
}

const PERMISSION_FIELDS = [
  { key: 'readTeamScope' as const, label: 'See all team clients' },
  { key: 'billingManage' as const, label: 'Manage billing' },
  { key: 'modifyPlans' as const, label: 'Assign or replace plans' },
  { key: 'markPayment' as const, label: 'Confirm client payments' },
]

function InviteForm({ roles, onClose, onInvited }: { roles: RoleRow[]; onClose: () => void; onInvited: () => void }) {
  const [email, setEmail] = useState('')
  const [fullName, setFullName] = useState('')
  const [roleName, setRoleName] = useState(roles[0]?.name ?? 'assistant')
  const [timezones, setTimezones] = useState('')
  const [regions, setRegions] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  const list = (text: string) => (text.trim() ? text.split(',').map(v => v.trim()) : null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    setError(null)
    setDone(false)
    const supabase = createSupabaseBrowserClient()
    const {
      data: { session },
    } = await supabase.auth.getSession()
    const token = session?.access_token
    if (!token) {
      setLoading(false)
      setError('Session expired. Refresh and try again.')
      return
    }

    try {
      const res = await fetch('/api/staff/invite', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          email,
          full_name: fullName,
          role_name: roleName,
          assigned_timezones: list(timezones),
          assigned_regions: list(regions),
        }),
      })
      if (!res.ok) {
        const json = await res.json().catch(() => ({}))
        setError(json.error ?? 'Something went wrong.')
        return
      }
      setDone(true)
      setEmail('')
      setFullName('')
      onInvited()
    } catch {
      setError('Something went wrong.')
    } finally {
      setLoading(false)
    }
  }

  return (
    <form className={s.strip} onSubmit={handleSubmit}>
      <input className={s.field} required minLength={2} maxLength={100} placeholder="Full name" aria-label="Full name" value={fullName} onChange={e => setFullName(e.target.value)} />
      <input className={s.field} type="email" required placeholder="Email" aria-label="Email" value={email} onChange={e => setEmail(e.target.value)} />
      <select className={s.field} aria-label="Role" value={roleName} onChange={e => setRoleName(e.target.value)}>
        {roles.map(r => (
          <option key={r.id} value={r.name}>
            {roleLabel(r.name, roles)}
            {r.description ? ` (${r.description})` : ''}
          </option>
        ))}
      </select>
      <input className={s.field} size={34} placeholder="Timezones, comma separated (optional)" aria-label="Timezones, comma separated" value={timezones} onChange={e => setTimezones(e.target.value)} />
      <input className={s.field} placeholder="Regions (optional)" aria-label="Regions, comma separated" value={regions} onChange={e => setRegions(e.target.value)} />
      <button type="submit" className="b main" disabled={loading}>
        {loading ? 'Sending…' : 'Send invite'}
      </button>
      <button type="button" className="b" onClick={onClose}>
        {done ? 'Close' : 'Cancel'}
      </button>
      {done && <span role="status">Invite sent. They get an email to set a password.</span>}
      {error && <span role="alert" className="bad">{error}</span>}
    </form>
  )
}

function NewRoleForm({ onClose, onCreated }: { onClose: () => void; onCreated: (role: RoleRow) => void }) {
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const { data, error: rpcError } = await createSupabaseBrowserClient().rpc('create_custom_role', {
      p_name: name,
      p_description: description || undefined,
      p_read_team_scope: false,
      p_billing_manage: false,
      p_modify_plans: false,
      p_mark_payment: false,
    })
    setSaving(false)
    if (rpcError || !data) {
      setError(rpcError?.message ?? 'Could not create role.')
      return
    }
    onCreated({
      id: data as unknown as string,
      name: name.trim(),
      description: description || null,
      locked: false,
      readTeamScope: false,
      billingManage: false,
      modifyPlans: false,
      markPayment: false,
    })
  }

  return (
    <form className={s.strip} onSubmit={handleSubmit}>
      <input className={s.field} required maxLength={100} placeholder="Role name" aria-label="Role name" value={name} onChange={e => setName(e.target.value)} />
      <input className={s.field} size={40} maxLength={200} placeholder="Description (optional)" aria-label="Description" value={description} onChange={e => setDescription(e.target.value)} />
      <button type="submit" className="b main" disabled={saving}>
        {saving ? 'Saving…' : 'Create role'}
      </button>
      <button type="button" className="b" onClick={onClose}>
        Cancel
      </button>
      <span className="mute">Tick its permissions in the table.</span>
      {error && <span role="alert" className="bad">{error}</span>}
    </form>
  )
}

// Custom roles save on every change; built-in roles are read only.
function RoleLine({ role, label, onSaved }: { role: RoleRow; label: string; onSaved: (role: RoleRow) => void }) {
  const [description, setDescription] = useState(role.description ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  async function save(next: RoleRow) {
    setSaving(true)
    setError(null)
    const { error: rpcError } = await createSupabaseBrowserClient().rpc('update_custom_role_permissions', {
      p_role_id: next.id,
      p_description: next.description || undefined,
      p_read_team_scope: next.readTeamScope,
      p_billing_manage: next.billingManage,
      p_modify_plans: next.modifyPlans,
      p_mark_payment: next.markPayment,
    })
    setSaving(false)
    if (rpcError) {
      setError(rpcError.message)
      return
    }
    onSaved(next)
  }

  return (
    <div className={`r ${s.role}`}>
      <span className={s.two}>
        <strong className={s.name}>{label}</strong>
        {role.locked ? (
          <small>{role.description ? `${role.description}, built in` : 'Built in'}</small>
        ) : (
          <input
            className={s.field}
            maxLength={200}
            placeholder="Description (optional)"
            aria-label={`${label} description`}
            value={description}
            readOnly={saving}
            onChange={e => setDescription(e.target.value)}
            onBlur={() => {
              if (description !== (role.description ?? '')) save({ ...role, description: description || null })
            }}
            onKeyDown={e => {
              if (e.key === 'Enter') e.currentTarget.blur()
            }}
          />
        )}
      </span>
      {PERMISSION_FIELDS.map(f => (
        <label key={f.key}>
          <input
            type="checkbox"
            className={s.check}
            aria-label={`${label}: ${f.label}`}
            checked={role[f.key]}
            disabled={role.locked || saving}
            onChange={e => save({ ...role, description: description || null, [f.key]: e.target.checked })}
          />
          <span>{f.label}</span>
        </label>
      ))}
      <span role="alert" className="bad">{error}</span>
    </div>
  )
}

export default function TeamClient({ staff, activeClients, roles: initialRoles }: { staff: StaffRow[]; activeClients: ActiveClientOption[]; roles: RoleRow[] }) {
  const router = useRouter()
  const [refreshing, startRefresh] = useTransition()
  const [roles, setRoles] = useState(initialRoles)
  const [tab, setTab] = useState<'staff' | 'roles'>('staff')
  const [adding, setAdding] = useState(false)
  const [openId, setOpenId] = useState<string | null>(null)
  const [pickId, setPickId] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const busy = saving || refreshing

  const refresh = () => startRefresh(() => router.refresh())

  async function run(call: () => PromiseLike<{ error: { message: string } | null }>) {
    setSaving(true)
    setError(null)
    const { error: rpcError } = await call()
    setSaving(false)
    if (rpcError) setError(rpcError.message)
    return !rpcError
  }

  async function toggleStatus(m: StaffRow) {
    const supabase = createSupabaseBrowserClient()
    const status = m.status === 'active' ? 'disabled' : 'active'
    if (!(await run(() => supabase.rpc('update_staff_status', { p_assignment_id: m.id, p_status: status })))) return
    if (status === 'disabled' && m.assignedClients.length > 0) {
      await run(() => supabase.rpc('reassign_staff_clients', { p_from_staff_id: m.userId }))
    }
    refresh()
  }

  async function assign(m: StaffRow, clientId: string, rpc: 'assign_staff_to_client' | 'remove_staff_from_client') {
    const supabase = createSupabaseBrowserClient()
    if (await run(() => supabase.rpc(rpc, { p_staff_id: m.userId, p_client_id: clientId }))) refresh()
  }

  return (
    <div className={`screen ${s.page}`}>
      <div className="bar">
        <div className="qtabs">
          {(
            [
              ['staff', 'Staff', staff.length],
              ['roles', 'Roles', roles.length],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() => {
                setTab(key)
                setAdding(false)
              }}
            >
              {label}
              <sup>{count}</sup>
            </button>
          ))}
        </div>
        <button type="button" className="b main" onClick={() => setAdding(true)}>
          {tab === 'staff' ? 'Invite staff' : 'New role'}
        </button>
      </div>

      {adding && tab === 'staff' && <InviteForm roles={roles} onClose={() => setAdding(false)} onInvited={refresh} />}
      {adding && tab === 'roles' && (
        <NewRoleForm
          onClose={() => setAdding(false)}
          onCreated={role => {
            setRoles(prev => [...prev, role])
            setAdding(false)
          }}
        />
      )}
      {error && <p role="alert" className={`${s.note} bad`}>{error}</p>}

      {tab === 'roles' ? (
        <>
          <div className={`r cols ${s.role}`}>
            <span>Role</span>
            {PERMISSION_FIELDS.map(f => (
              <span key={f.key}>{f.label}</span>
            ))}
            <span />
          </div>
          {roles.map(r => (
            <RoleLine key={r.id} role={r} label={roleLabel(r.name, roles)} onSaved={next => setRoles(prev => prev.map(x => (x.id === next.id ? next : x)))} />
          ))}
          <p className={s.note}>Built-in roles cannot be changed.</p>
        </>
      ) : staff.length === 0 ? (
        <p className="empty">No team members yet.</p>
      ) : (
        <>
          <div className={`r cols ${s.staff}`}>
            <span>Name</span>
            <span>Role</span>
            <span>Status</span>
            <span>Clients</span>
            <span />
          </div>
          {staff.map(m => {
            const names = m.assignedClients.map(c => c.name).join(', ')
            const free = activeClients.filter(c => !m.assignedClients.some(a => a.id === c.id))
            const picked = free.some(c => c.id === pickId) ? pickId : (free[0]?.id ?? '')
            const open = openId === m.id
            return (
              <div key={m.id}>
                <div className={`r ${s.staff}`}>
                  <span className={s.two}>
                    <strong className={s.name}>{m.fullName}</strong>
                    <small>{m.email}</small>
                  </span>
                  <span>{roleLabel(m.roleName, roles)}</span>
                  <span className={m.status === 'active' ? s.v : 'mute'}>{m.status === 'active' ? 'Active' : 'Disabled'}</span>
                  <span className="cut mute" title={names}>
                    {names ? (
                      <>
                        <b>{m.assignedClients.length}</b>&nbsp; {names}
                      </>
                    ) : (
                      'None'
                    )}
                  </span>
                  <span className={s.acts}>
                    <button type="button" className="b" aria-expanded={open} onClick={() => setOpenId(open ? null : m.id)}>
                      {open ? 'Close' : 'Edit clients'}
                    </button>
                    <button type="button" className="b" disabled={busy} onClick={() => toggleStatus(m)}>
                      {m.status === 'active' ? 'Disable' : 'Enable'}
                    </button>
                  </span>
                </div>
                {open && (
                  <div className={s.strip}>
                    {m.assignedClients.length === 0 && <span className="mute">No clients assigned.</span>}
                    {m.assignedClients.map(c => (
                      <span key={c.id} className={s.chip}>
                        {c.name}
                        <button type="button" className="b" aria-label={`Remove ${c.name}`} disabled={busy} onClick={() => assign(m, c.id, 'remove_staff_from_client')}>
                          Remove
                        </button>
                      </span>
                    ))}
                    {free.length > 0 && (
                      <>
                        <select className={s.field} aria-label="Client to add" value={picked} onChange={e => setPickId(e.target.value)}>
                          {free.map(c => (
                            <option key={c.id} value={c.id}>
                              {c.full_name}
                            </option>
                          ))}
                        </select>
                        <button type="button" className="b main" disabled={busy} onClick={() => assign(m, picked, 'assign_staff_to_client')}>
                          Add
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )
          })}
          <p className={s.note}>Disabling someone also removes their client assignments.</p>
        </>
      )}
    </div>
  )
}
