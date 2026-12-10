import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createSupabaseServerClient } from '@coaching/supabase/ssr-server'
import { isAlertVisible } from '../../../lib/alert-visibility'
import DashboardClient from './_components/DashboardClient'
import { dayBefore, DAYS, type Log } from './_components/today'

function weekNumberSince(assignedAt: string): number {
  const assigned = new Date(assignedAt)
  const now = new Date()
  const diffDays = Math.floor((now.getTime() - assigned.getTime()) / (1000 * 60 * 60 * 24))
  return Math.max(1, Math.floor(diffDays / 7) + 1)
}

export default async function DashboardPage() {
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
    .select('id, role_type, status')
    .eq('id', user.id)
    .single()

  if (
    !platformUser ||
    platformUser.status !== 'active' ||
    platformUser.role_type !== 'coach'
  ) {
    redirect('/login')
  }

  const today = new Date().toISOString().slice(0, 10)
  const since = dayBefore(today, DAYS - 1)

  // Paged: 14 days of logs passes the 1000-row API cap at about 70 clients.
  async function fetchLogs() {
    const rows: Log[] = []
    for (let from = 0; ; from += 1000) {
      const { data, error } = await supabase
        .from('daily_logs')
        .select('client_id, log_date, weight, steps, questions')
        .gte('log_date', since)
        .lte('log_date', today)
        .order('log_date')
        .order('client_id')
        .range(from, from + 999)
      if (error) return { data: rows, error }
      rows.push(...(data ?? []))
      if ((data?.length ?? 0) < 1000) return { data: rows, error: null }
    }
  }

  const [flashCardsRes, clientsRes, logsRes, subscriptionRes, planAssignmentsRes, unreadMessagesRes, attentionRes] =
    await Promise.all([
      supabase.from('flash_cards').select('id, client_id, status, reason, notes, last_log_at'),
      supabase
        .from('clients')
        .select('id, platform_users(full_name, status)')
        .eq('coach_id', user.id),
      fetchLogs(),
      supabase
        .from('coach_subscriptions')
        .select('plan_name, current_period_end, status')
        .eq('coach_id', user.id)
        .maybeSingle(),
      supabase
        .from('plan_assignments')
        .select('client_id, plan_id, assigned_at, plans!plan_assignments_plan_id_fkey(title, type)')
        .eq('status', 'active'),
      supabase
        .from('messages')
        .select('id', { count: 'exact', head: true })
        .eq('recipient_id', user.id)
        .is('read_at', null),
      supabase
        .from('absence_events')
        .select('*')
        .neq('action_taken', 'resolved')
        .order('level', { ascending: false }) // '72h' > '48h' > '24h' lexically descending — matches urgency (most urgent first)
        .order('trigger_date', { ascending: false })
        // Cleared/expired rows are filtered after the fetch, so fetch up to the API row cap.
        .limit(1000),
    ])

  const clients = (clientsRes.data ?? []).map(c => {
    const pu = c.platform_users as {
      full_name: string | null
      status: string | null
    } | null
    return {
      id: c.id,
      status: (pu?.status as string) ?? 'active',
      full_name: pu?.full_name ?? null,
    }
  })

  const planByClient = new Map<string, { title: string; week: number; assigned_at: string }>()
  for (const row of planAssignmentsRes.data ?? []) {
    const plan = row.plans as { title: string; type: string } | null
    if (!plan) continue
    const existing = planByClient.get(row.client_id)
    if (!existing || row.assigned_at > existing.assigned_at) {
      planByClient.set(row.client_id, {
        title: plan.title,
        assigned_at: row.assigned_at,
        week: weekNumberSince(row.assigned_at),
      })
    }
  }

  const subscription = subscriptionRes.data

  return (
    <DashboardClient
      today={today}
      clients={clients}
      flashCards={flashCardsRes.data ?? []}
      logs={logsRes.data}
      alerts={(attentionRes.data ?? []).filter(row => isAlertVisible(row))}
      planByClientId={Object.fromEntries(planByClient)}
      trialEndsAt={subscription?.plan_name === 'trial' ? subscription.current_period_end : null}
      unreadCount={unreadMessagesRes.count ?? 0}
      loadFailed={!!(clientsRes.error || flashCardsRes.error || logsRes.error || attentionRes.error)}
    />
  )
}
