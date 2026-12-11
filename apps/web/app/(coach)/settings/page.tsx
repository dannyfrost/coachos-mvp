import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { createSupabaseServerClient } from '@coaching/supabase/ssr-server'
import SettingsClient from './_components/SettingsClient'

export default async function SettingsPage() {
  const cookieStore = cookies()
  const supabase = createSupabaseServerClient({
    getAll() {
      return cookieStore.getAll()
    },
    setAll() {},
  })

  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) redirect('/login')

  const { data: platformUser } = await supabase
    .from('platform_users')
    .select('role_type, full_name, email')
    .eq('id', user.id)
    .single()
  if (platformUser?.role_type !== 'coach') redirect('/dashboard')

  const { data: coach, error } = await supabase.from('coaches').select('workspace_name, timezone, settings').eq('id', user.id).single()

  if (error || !coach) {
    console.error('coaches fetch error', error)
    return <p className="empty bad">Failed to load settings.</p>
  }

  // Live roster: days since each active client's last check-in, so thresholds can be previewed on real people.
  const { data: clientRows } = await supabase.from('clients').select('id')
  const ids = (clientRows ?? []).map(c => c.id)
  let roster: { name: string; days: number | null }[] = []
  if (ids.length > 0) {
    const [{ data: people }, { data: logs }] = await Promise.all([
      supabase.from('platform_users').select('id, full_name, status').in('id', ids).eq('status', 'active'),
      supabase.from('daily_logs').select('client_id, log_date').in('client_id', ids).order('log_date', { ascending: false }).limit(5000),
    ])
    const last = new Map<string, string>()
    for (const l of logs ?? []) if (!last.has(l.client_id)) last.set(l.client_id, l.log_date)
    const today = Date.now()
    roster = (people ?? []).map(p => {
      const d = last.get(p.id)
      return { name: p.full_name || 'Client', days: d ? Math.max(0, Math.floor((today - new Date(d).getTime()) / 86400000)) : null }
    })
  }

  const settings = (coach.settings ?? {}) as Record<string, unknown>

  return (
    <SettingsClient
      roster={roster}
      coachName={platformUser?.full_name ?? ''}
      coachEmail={platformUser?.email ?? user.email ?? ''}
      workspaceName={coach.workspace_name}
      timezone={coach.timezone}
      absenceWarningDays={typeof settings.absence_warning_days === 'number' ? settings.absence_warning_days : 2}
      absenceCriticalDays={typeof settings.absence_critical_days === 'number' ? settings.absence_critical_days : 4}
      weightStagnationDays={typeof settings.weight_stagnation_days === 'number' ? settings.weight_stagnation_days : 7}
      escalation24h={settings.escalation_24h !== false}
      escalation48h={settings.escalation_48h !== false}
      escalation72h={settings.escalation_72h !== false}
    />
  )
}
