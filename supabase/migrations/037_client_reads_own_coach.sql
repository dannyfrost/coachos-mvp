-- Client reads their own coach row (034 closed cross-tenant read; this restores the narrow case).
create policy platform_users_client_reads_own_coach on public.platform_users
  for select to authenticated using (id = private.get_my_coach_id());
