-- ============================================================
-- Gate 0: G0-18 update_today_log client local date (migration 033)
--   * Exactly one signature exists; anon cannot execute it.
--   * No p_log_date writes CURRENT_DATE (old installed apps).
--   * CURRENT_DATE - 1 and + 1 are accepted; +/- 2 is rejected.
--   * Photo evidence and partial-update preserve follow the target date.
--
-- UUIDs:
--   coach   = 02000018-0000-0000-0000-000000000001
--   client  = 02000018-0000-0000-0000-000000000002
-- ============================================================

BEGIN;

SELECT plan(12);

INSERT INTO auth.users (id, is_sso_user, is_anonymous)
VALUES
  ('02000018-0000-0000-0000-000000000001', false, false),
  ('02000018-0000-0000-0000-000000000002', false, false);

INSERT INTO public.platform_users (id, email, full_name, role_type, status)
VALUES
  ('02000018-0000-0000-0000-000000000001', 'coach@g0-18.test',  'Coach G18',  'coach',  'active'),
  ('02000018-0000-0000-0000-000000000002', 'client@g0-18.test', 'Client G18', 'client', 'active');

INSERT INTO public.coaches (id, workspace_name, timezone)
VALUES ('02000018-0000-0000-0000-000000000001', 'WS G18', 'UTC');

INSERT INTO public.clients (id, coach_id)
VALUES ('02000018-0000-0000-0000-000000000002', '02000018-0000-0000-0000-000000000001');

INSERT INTO storage.objects (id, bucket_id, name)
VALUES (gen_random_uuid(), 'tenant-media',
        '02000018-0000-0000-0000-000000000001/02000018-0000-0000-0000-000000000002/1_weight.jpeg');

SELECT is(
  (SELECT count(*)::int FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'update_today_log'),
  1, 'exactly one update_today_log signature');

SELECT ok(NOT has_function_privilege('anon', 'public.update_today_log(numeric,integer,text,text,text,text,date)', 'EXECUTE'),
  'anon cannot execute');

SELECT set_config('request.jwt.claims',
  '{"sub": "02000018-0000-0000-0000-000000000002", "role": "authenticated"}', true);
SET LOCAL ROLE authenticated;

SELECT lives_ok($$ SELECT public.update_today_log(p_steps := 100) $$, 'call without date runs');
SELECT is((SELECT steps FROM public.daily_logs WHERE client_id='02000018-0000-0000-0000-000000000002' AND log_date=CURRENT_DATE),
  100, 'no date writes CURRENT_DATE');

SELECT lives_ok(
  $$ SELECT public.update_today_log(
       p_weight := 80.5,
       p_weight_photo_key := '02000018-0000-0000-0000-000000000001/02000018-0000-0000-0000-000000000002/1_weight.jpeg',
       p_log_date := CURRENT_DATE - 1) $$,
  'yesterday is accepted');

SELECT lives_ok($$ SELECT public.update_today_log(p_steps := 200, p_log_date := CURRENT_DATE - 1) $$,
  'steps-only update on yesterday runs');
SELECT is((SELECT weight FROM public.daily_logs WHERE client_id='02000018-0000-0000-0000-000000000002' AND log_date=CURRENT_DATE - 1),
  80.5::numeric, 'weight preserved on the target date');

SELECT throws_ok($$ SELECT public.update_today_log(p_weight := 81.0) $$,
  'weight requires a scale photo',
  'evidence on another date does not count for today');

SELECT lives_ok($$ SELECT public.update_today_log(p_steps := 300, p_log_date := CURRENT_DATE + 1) $$,
  'tomorrow is accepted');
SELECT is((SELECT steps FROM public.daily_logs WHERE client_id='02000018-0000-0000-0000-000000000002' AND log_date=CURRENT_DATE + 1),
  300, 'tomorrow row written');

SELECT throws_ok($$ SELECT public.update_today_log(p_steps := 1, p_log_date := CURRENT_DATE - 2) $$,
  'log date out of range', 'two days back is rejected');
SELECT throws_ok($$ SELECT public.update_today_log(p_steps := 1, p_log_date := CURRENT_DATE + 2) $$,
  'log date out of range', 'two days ahead is rejected');

SELECT * FROM finish();

ROLLBACK;
