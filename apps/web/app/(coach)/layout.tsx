import { cookies } from 'next/headers'
import { redirect } from 'next/navigation'
import { createSupabaseServerClient } from '@coaching/supabase/ssr-server'
import { Shell } from './_components/Shell'

export default async function CoachLayout({ children }: { children: React.ReactNode }) {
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

  const [{ data: platformUser }, { data: coach }, unreadRes] = await Promise.all([
    supabase.from('platform_users').select('full_name').eq('id', user.id).single(),
    supabase.from('coaches').select('workspace_name').eq('id', user.id).single(),
    supabase
      .from('messages')
      .select('*', { count: 'exact', head: true })
      .eq('recipient_id', user.id)
      .is('read_at', null),
  ])

  return (
    <Shell
      coachId={user.id}
      coachName={platformUser?.full_name ?? 'Coach'}
      workspaceName={coach?.workspace_name ?? 'Workspace'}
      initialUnread={unreadRes.count ?? 0}
    >
      {children}
    </Shell>
  )
}
