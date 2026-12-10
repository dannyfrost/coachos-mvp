-- ============================================================
-- 035_security_hardening.sql
-- Audit P2/P3 database fixes and Supabase advisor warnings.
--
-- RPCs now live in `private` (SECURITY DEFINER) behind SECURITY INVOKER
-- wrappers in `public`. To change one later, CREATE OR REPLACE the
-- `private` function. A signature change needs both. Never re-create a
-- SECURITY DEFINER function in `public`.
-- Note: 033 was written before this and targets `public`; adapt it first.
-- ============================================================

-- 1. Blocked and unknown users get no role. get_my_role returns a
--    sentinel, not NULL: `IF role != 'coach' THEN RAISE` is skipped on NULL.
create or replace function private.get_my_role()
returns text language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case when status in ('suspended','banned','deactivated') then 'blocked'
                else role_type::text end
      from public.platform_users where id = auth.uid()
  ), 'none')
$$;

create or replace function private.get_my_coach_id()
returns uuid language sql stable security definer set search_path = '' as $$
  select case pu.role_type
      when 'coach' then pu.id
      when 'assistant' then (select sa.coach_id from public.staff_assignments sa
                              where sa.user_id = pu.id and sa.status = 'active')
      when 'client' then (select cl.coach_id from public.clients cl where cl.id = pu.id)
      else null
    end
    from public.platform_users pu
   where pu.id = auth.uid() and pu.status not in ('suspended','banned','deactivated')
$$;

create or replace function private.is_my_assigned_client(p_client_id uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select coalesce((
    select case pu.role_type
        when 'coach' then exists (select 1 from public.clients cl
                                   where cl.id = p_client_id and cl.coach_id = pu.id)
        when 'assistant' then exists (select 1 from public.client_staff_assignments csa
                                       where csa.client_id = p_client_id and csa.staff_id = pu.id)
        when 'client' then p_client_id = pu.id
        else false
      end
      from public.platform_users pu
     where pu.id = auth.uid() and pu.status not in ('suspended','banned','deactivated')
  ), false)
$$;

create or replace function private.has_permission(p_permission text)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1
      from public.staff_assignments sa
      join public.platform_users pu on pu.id = sa.user_id
      join public.role_permissions rp on rp.role_id = sa.role_id
     where sa.user_id = auth.uid()
       and sa.status = 'active'
       and pu.status not in ('suspended','banned','deactivated')
       and rp.permission = p_permission
       and rp.granted = true
  )
$$;

alter policy messages_recipient_select on public.messages
  using (recipient_id = auth.uid() and coach_id = private.get_my_coach_id());
alter policy messages_sender_select on public.messages
  using (sender_id = auth.uid() and coach_id = private.get_my_coach_id());

-- 2. daily_logs is written only through update_today_log.
drop policy if exists daily_logs_client_insert on public.daily_logs;
drop policy if exists daily_logs_client_update_own on public.daily_logs;
revoke insert, update, delete on public.daily_logs from anon, authenticated;

-- 3. meal_entries writes: own workspace, active accounts only.
alter policy meal_entries_client_insert on public.meal_entries
  with check (
    private.get_my_role() = 'client'
    and client_id = auth.uid()
    and coach_id = private.get_my_coach_id()
    and exists (select 1 from public.platform_users pu where pu.id = auth.uid() and pu.status = 'active')
  );
alter policy meal_entries_client_update_own on public.meal_entries
  with check (
    private.get_my_role() = 'client'
    and client_id = auth.uid()
    and coach_id = private.get_my_coach_id()
    and exists (select 1 from public.platform_users pu where pu.id = auth.uid() and pu.status = 'active')
  );

-- 4. Stored photo keys must sit in the row owner's folder (the service
--    role signs and deletes them).
alter table public.meal_entries add constraint meal_entries_photo_key_path check (
  photo_key is null or (
    photo_key ~ ('^' || coach_id::text || '/' || client_id::text || '/[A-Za-z0-9._-]+$')
    and photo_key !~ '/[.]{1,2}$'));
alter table public.daily_logs add constraint daily_logs_weight_photo_key_path check (
  weight_photo_key is null or (
    weight_photo_key ~ ('^' || coach_id::text || '/' || client_id::text || '/[A-Za-z0-9._-]+$')
    and weight_photo_key !~ '/[.]{1,2}$'));
alter table public.daily_logs add constraint daily_logs_meal_photo_key_path check (
  meal_photo_key is null or (
    meal_photo_key ~ ('^' || coach_id::text || '/' || client_id::text || '/[A-Za-z0-9._-]+$')
    and meal_photo_key !~ '/[.]{1,2}$'));

-- 5. Move callable SECURITY DEFINER functions out of the exposed schema.
grant usage on schema private to authenticated, service_role;

do $do$
declare
  f record;
  v_params text;
  v_body text;
begin
  set local search_path = '';  -- so type names below come out schema-qualified
  for f in
    select p.oid, p.proname, p.provolatile, p.pronargs,
           pg_catalog.pg_get_function_identity_arguments(p.oid) as ident,
           pg_catalog.pg_get_function_arguments(p.oid) as args,
           pg_catalog.pg_get_function_result(p.oid) as result
      from pg_catalog.pg_proc p
      join pg_catalog.pg_namespace n on n.oid = p.pronamespace
     where n.nspname = 'public' and p.prosecdef and p.prokind = 'f'
       and p.prorettype <> 'pg_catalog.trigger'::pg_catalog.regtype
       and not exists (select 1 from pg_catalog.pg_depend d where d.objid = p.oid and d.deptype = 'e')
  loop
    select coalesce(pg_catalog.string_agg('$' || i, ', ' order by i), '')
      into v_params from pg_catalog.generate_series(1, f.pronargs) i;
    v_body := case when f.result = 'void' then 'select ' else 'select * from ' end
              || pg_catalog.format('private.%I(%s)', f.proname, v_params);

    execute pg_catalog.format('alter function public.%I(%s) set schema private', f.proname, f.ident);
    execute pg_catalog.format(
      'create function public.%I(%s) returns %s language sql %s security invoker set search_path = %L as %L',
      f.proname, f.args, f.result,
      case f.provolatile when 's' then 'stable' when 'i' then 'immutable' else 'volatile' end,
      '', v_body);
    execute pg_catalog.format('revoke all on function private.%I(%s) from public, anon', f.proname, f.ident);
    execute pg_catalog.format('revoke all on function public.%I(%s) from public, anon', f.proname, f.ident);
    execute pg_catalog.format('grant execute on function private.%I(%s) to authenticated, service_role', f.proname, f.ident);
    execute pg_catalog.format('grant execute on function public.%I(%s) to authenticated, service_role', f.proname, f.ident);
  end loop;
end
$do$;

revoke all on function public.notify_new_message() from public, anon, authenticated;

alter default privileges for role postgres revoke execute on functions from public;
alter default privileges for role postgres in schema public revoke execute on functions from anon;

-- 6. Rate limiting for the API routes (service role only).
create table if not exists private.rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  hits integer not null default 1
);

create or replace function public.rate_limit_hit(p_key text, p_max integer, p_window_seconds integer)
returns boolean language sql security definer set search_path = '' as $$
  insert into private.rate_limits as r (key) values (p_key)
  on conflict (key) do update set
    hits = case when r.window_start < now() - make_interval(secs => p_window_seconds) then 1 else r.hits + 1 end,
    window_start = case when r.window_start < now() - make_interval(secs => p_window_seconds) then now() else r.window_start end
  returning hits <= p_max
$$;
revoke all on function public.rate_limit_hit(text, integer, integer) from public, anon, authenticated;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;

-- 7. pg_net out of `public` (its objects stay in schema `net`).
drop extension if exists pg_net;
create extension pg_net with schema extensions;
