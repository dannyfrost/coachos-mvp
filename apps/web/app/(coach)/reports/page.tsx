import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { createSupabaseServerClient } from '@coaching/supabase/ssr-server'
import ReportsClient from './_components/ReportsClient'
import { buildReport, dateIn } from './_lib/shape'

export default async function ReportsPage() {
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
  const coachId = user.id

  const { data: coach } = await supabase.from('coaches').select('timezone').eq('id', coachId).single()
  const now = new Date()
  let timeZone = coach?.timezone || 'UTC'
  try {
    dateIn(now, timeZone)
  } catch {
    timeZone = 'UTC'
  }
  const from = dateIn(new Date(now.getTime() - 14 * 86_400_000), timeZone)

  // 15 days per client passes the API row cap quickly, and missing rows would read as "slipping".
  async function fetchLogs() {
    const rows: { client_id: string; log_date: string; weight: number | null }[] = []
    for (let start = 0; ; start += 1000) {
      const { data, error } = await supabase
        .from('daily_logs')
        .select('client_id, log_date, weight')
        .eq('coach_id', coachId)
        .gte('log_date', from)
        .order('log_date')
        .order('client_id')
        .range(start, start + 999)
      rows.push(...(data ?? []))
      if (error || !data || data.length < 1000) return { data: rows, error }
    }
  }

  const results = await Promise.all([
    supabase.from('clients').select('id, platform_users(full_name, status)').eq('coach_id', coachId),
    fetchLogs(),
    supabase.from('client_subscriptions').select('client_id, status, end_date').eq('coach_id', coachId),
    supabase
      .from('messages')
      .select('sender_id, content, created_at')
      .eq('recipient_id', coachId)
      .is('read_at', null)
      .order('created_at', { ascending: false }),
    supabase
      .from('absence_events')
      .select('id, client_id, level, action_taken, created_at, resolved_at')
      .eq('coach_id', coachId)
      // Pending sorts first, so history can never push open absences past the API row cap.
      .order('action_taken')
      .order('created_at', { ascending: false }),
    supabase
      .from('plan_assignments')
      .select('client_id, assigned_at, plans!plan_assignments_plan_id_fkey(title)')
      .eq('coach_id', coachId)
      .eq('status', 'active'),
    supabase.from('staff_assignments').select('user_id, status, platform_users(full_name)').eq('coach_id', coachId),
    supabase.from('client_staff_assignments').select('staff_id, client_id').eq('coach_id', coachId),
    supabase.from('flash_cards').select('status').eq('coach_id', coachId),
  ])
  const [clients, logs, subscriptions, messages, absences, plans, staff, assignments, flashCards] = results
  const failed = results.find(r => r.error)
  if (failed) console.error('reports fetch error', failed.error)

  const report = buildReport({
    now,
    timeZone,
    clients: (clients.data ?? []).map(c => {
      const pu = c.platform_users as { full_name: string | null; status: string } | null
      return { id: c.id, name: pu?.full_name ?? 'Unknown', status: pu?.status ?? '' }
    }),
    logs: logs.data ?? [],
    subscriptions: subscriptions.data ?? [],
    messages: messages.data ?? [],
    absences: absences.data ?? [],
    plans: (plans.data ?? []).map(p => ({
      client_id: p.client_id,
      assigned_at: p.assigned_at,
      title: (p.plans as { title: string } | null)?.title ?? 'Plan',
    })),
    staff: (staff.data ?? []).map(s => ({
      user_id: s.user_id,
      status: s.status,
      name: (s.platform_users as { full_name: string } | null)?.full_name ?? 'Unknown',
    })),
    assignments: assignments.data ?? [],
    flashCards: flashCards.data ?? [],
  })

  return <ReportsClient report={report} loadFailed={!!failed} />
}
