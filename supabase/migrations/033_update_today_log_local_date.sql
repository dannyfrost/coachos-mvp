-- ============================================================
-- 033_update_today_log_local_date.sql
-- FIX: update_today_log wrote CURRENT_DATE (database clock, UTC) while
-- the mobile app reads "today" from the phone's local date, so Ontario
-- evening and Algeria just-after-midnight submits landed on the wrong
-- day. Adds an optional p_log_date (the client's local date), accepted
-- only within 1 day of CURRENT_DATE. Omitted or NULL keeps the old
-- behaviour, so installed apps keep working.
--
-- The old 6-argument signature is dropped first: keeping both would make
-- calls ambiguous (see 021). Otherwise this is 027's body unchanged.
-- Subscription expiry deliberately stays on CURRENT_DATE so a client
-- cannot backdate past it. Existing rows are not touched.
--
-- Apply after 032.
-- ============================================================

BEGIN;

DROP FUNCTION IF EXISTS public.update_today_log(numeric, integer, text, text, text, text);

CREATE FUNCTION public.update_today_log(
  p_weight             numeric  DEFAULT NULL,
  p_steps              integer  DEFAULT NULL,
  p_meal_description   text     DEFAULT NULL,
  p_meal_photo_key     text     DEFAULT NULL,
  p_questions          text     DEFAULT NULL,
  p_weight_photo_key   text     DEFAULT NULL,
  p_log_date           date     DEFAULT NULL
)
RETURNS SETOF public.daily_logs
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
  v_coach_id   uuid;
  v_status     public.user_status;
  v_sub_status public.client_subscription_status;
  v_sub_end    date;
  v_log_date   date := COALESCE(p_log_date, CURRENT_DATE);
BEGIN
  IF private.get_my_role() != 'client' THEN
    RAISE EXCEPTION 'permission denied: client only';
  END IF;

  SELECT pu.status
    INTO v_status
    FROM public.platform_users pu
   WHERE pu.id = auth.uid();

  IF v_status NOT IN ('active') THEN
    RAISE EXCEPTION 'client account is not active (status: %)', v_status;
  END IF;

  SELECT cs.status, cs.end_date
    INTO v_sub_status, v_sub_end
    FROM public.client_subscriptions cs
   WHERE cs.client_id = auth.uid()
   ORDER BY cs.created_at DESC
   LIMIT 1;

  IF FOUND AND (v_sub_status = 'expired' OR v_sub_end < CURRENT_DATE) THEN
    RAISE EXCEPTION 'client subscription is expired';
  END IF;

  -- The client's local calendar date. Real UTC offsets never differ from
  -- the database date by more than one day.
  IF v_log_date NOT BETWEEN CURRENT_DATE - 1 AND CURRENT_DATE + 1 THEN
    RAISE EXCEPTION 'log date out of range';
  END IF;

  -- Evidence policy: a weight reading requires a scale photo.
  IF p_weight IS NOT NULL THEN
    IF p_weight_photo_key IS NOT NULL THEN
      -- New photo supplied: must be a real object in the caller's folder.
      IF split_part(p_weight_photo_key, '/', 2) <> auth.uid()::text
         OR NOT EXISTS (
           SELECT 1
             FROM storage.objects o
            WHERE o.bucket_id = 'tenant-media'
              AND o.name = p_weight_photo_key
         )
      THEN
        RAISE EXCEPTION 'invalid weight photo evidence';
      END IF;
    ELSIF NOT EXISTS (
      -- No new photo: that day's log must already carry stored evidence.
      SELECT 1
        FROM public.daily_logs dl
       WHERE dl.client_id = auth.uid()
         AND dl.log_date  = v_log_date
         AND dl.weight_photo_key IS NOT NULL
    ) THEN
      RAISE EXCEPTION 'weight requires a scale photo';
    END IF;
  END IF;

  v_coach_id := private.get_my_coach_id();

  INSERT INTO public.daily_logs
    (client_id, coach_id, log_date, weight, steps, meal_description, meal_photo_key, questions, weight_photo_key, created_at)
  VALUES
    (auth.uid(), v_coach_id, v_log_date, p_weight, p_steps, p_meal_description, p_meal_photo_key, p_questions, p_weight_photo_key, now())
  ON CONFLICT (client_id, log_date) DO UPDATE SET
    weight            = COALESCE(EXCLUDED.weight, public.daily_logs.weight),
    steps             = COALESCE(EXCLUDED.steps, public.daily_logs.steps),
    meal_description  = COALESCE(EXCLUDED.meal_description, public.daily_logs.meal_description),
    meal_photo_key    = COALESCE(EXCLUDED.meal_photo_key, public.daily_logs.meal_photo_key),
    questions         = COALESCE(EXCLUDED.questions, public.daily_logs.questions),
    weight_photo_key  = COALESCE(EXCLUDED.weight_photo_key, public.daily_logs.weight_photo_key);

  RETURN QUERY
  SELECT dl.*
    FROM public.daily_logs dl
   WHERE dl.client_id = auth.uid()
     AND dl.log_date  = v_log_date;
END;
$$;

-- A new function gets default EXECUTE grants; close PUBLIC and anon (see 024).
REVOKE EXECUTE ON FUNCTION public.update_today_log(numeric, integer, text, text, text, text, date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.update_today_log(numeric, integer, text, text, text, text, date) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
