-- 030: enable Supabase Realtime on public.messages so the coach web Shell can
-- subscribe to new-message INSERTs (live unread badge + toast). Row visibility
-- stays governed by the existing RLS SELECT policy on messages (a coach only
-- receives rows where they are recipient/sender). Idempotent.

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
     where pubname = 'supabase_realtime'
       and schemaname = 'public'
       and tablename = 'messages'
  ) then
    alter publication supabase_realtime add table public.messages;
  end if;
end $$;
