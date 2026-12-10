import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { createSupabaseServerClient } from '@coaching/supabase/ssr-server';
import ClientsClient from './_components/ClientsClient';
import { buildRoster, type ClientRow } from './_components/roster';

export default async function ClientsPage() {
  const cookieStore = cookies();
  const supabase = createSupabaseServerClient({
    getAll() {
      return cookieStore.getAll();
    },
    setAll() {},
  });

  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');

  const { data: rawClients, error: clientsError } = await supabase
    .from('clients')
    .select('id, coach_id, onboarding_completed, created_at, platform_users(full_name, email, status)')
    .eq('coach_id', user.id);

  if (clientsError) {
    console.error('clients fetch error', clientsError);
    return <p className="empty bad">Failed to load clients.</p>;
  }

  const clients = rawClients ?? [];
  const clientIds = clients.map((c) => c.id);

  const [subsResult, flashResult, staffResult] = await Promise.all([
    clientIds.length > 0
      ? supabase.from('client_subscriptions').select('*').in('client_id', clientIds)
      : Promise.resolve({ data: [], error: null }),
    clientIds.length > 0
      ? supabase.from('flash_cards').select('id, client_id, status, last_log_at, computed_at').in('client_id', clientIds)
      : Promise.resolve({ data: [], error: null }),
    clientIds.length > 0
      ? supabase.from('client_staff_assignments').select('client_id, platform_users!client_staff_assignments_staff_id_fkey(full_name)').in('client_id', clientIds)
      : Promise.resolve({ data: [], error: null }),
  ]);

  const allSubs = subsResult.data ?? [];
  const allFlash = flashResult.data ?? [];
  const allStaff = staffResult.data ?? [];

  const merged = buildRoster(
    clients.map((c) => ({
      id: c.id,
      onboarding_completed: c.onboarding_completed,
      created_at: c.created_at,
      platform_users: c.platform_users as ClientRow['platform_users'],
    })),
    allSubs,
    allFlash,
    allStaff,
    new Date(),
  );

  return <ClientsClient clients={merged} />;
}
