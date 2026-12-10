-- Two-coach isolation test. Creates a throwaway second workspace, checks
-- both directions, then raises: the report is the error message and
-- every row it created is rolled back. Safe to run on any database.
do $$
declare
  coach_a uuid; client_a uuid;
  coach_b uuid := gen_random_uuid(); client_b uuid := gen_random_uuid();
  out text := ''; n int; actor uuid; other uuid; label text; t text;

begin
  select coach_id, id into coach_a, client_a from public.clients limit 1;

  insert into auth.users (instance_id, id, aud, role, email)
  select '00000000-0000-0000-0000-000000000000', u, 'authenticated', 'authenticated', u || '@test.invalid'
    from unnest(array[coach_b, client_b]) u;
  insert into public.platform_users (id, email, full_name, role_type, status)
  values (coach_b, coach_b || '@test.invalid', 'Test Coach B', 'coach', 'active')
  on conflict (id) do nothing;
  insert into public.platform_users (id, email, full_name, role_type, status)
  values (client_b, client_b || '@test.invalid', 'Test Client B', 'client', 'active')
  on conflict (id) do nothing;
  insert into public.coaches (id, workspace_name, timezone) values (coach_b, 'Test B', 'UTC');
  insert into public.clients (id, coach_id) values (client_b, coach_b);
  insert into public.daily_logs (client_id, coach_id, log_date, steps) values (client_b, coach_b, current_date, 1);
  insert into public.plans select (jsonb_populate_record(p, jsonb_build_object('id', gen_random_uuid(), 'coach_id', coach_b))).* from public.plans p limit 1;

  -- Each actor must see 0 rows belonging to the other workspace.
  for label, actor, other in
    values ('coachA->B', coach_a, coach_b), ('clientA->B', client_a, coach_b),
           ('coachB->A', coach_b, coach_a), ('clientB->A', client_b, coach_a)
  loop
    perform set_config('request.jwt.claims', json_build_object('sub', actor, 'role', 'authenticated')::text, true);
    set local role authenticated;
    select count(*) into n from public.platform_users p
     where p.id = other or p.id in (select case when other = coach_b then client_b else client_a end);
    out := out || label || ' users=' || n;
    foreach t in array array['coaches','clients','client_subscriptions','staff_assignments','daily_logs','meal_entries','plans','plan_assignments','messages','flash_cards','absence_events'] loop
      execute format('select count(*) from public.%I where %I = $1', t, case when t = 'coaches' then 'id' else 'coach_id' end)
        into n using other;
      if n > 0 then out := out || ' LEAK ' || t || '=' || n; end if;
    end loop;
    reset role;
    out := out || '; ';
  end loop;

  raise exception 'RESULT % | SMOKE %', out, current_setting('qa.smoke', true);
end $$;
