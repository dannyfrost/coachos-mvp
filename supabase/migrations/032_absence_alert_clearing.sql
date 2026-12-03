-- ============================================================
-- Migration: 032_absence_alert_clearing
-- Purpose:   Let coaches clear checked alerts and let checked
--            alerts expire from the lists. Rows are never deleted.
--            checked_at: when action_taken last left/changed from
--                        its previous value to a non-pending one.
--            cleared_at: set when staff clear a checked alert.
-- Notes:
--   - Writes to cleared_at use the existing absence_events
--     UPDATE policies (008); no new policy or RPC.
--   - Already handled rows without a timestamp start their
--     expiry window when this migration runs.
--   - Idempotent: safe to re-run.
-- ============================================================

ALTER TABLE public.absence_events
  ADD COLUMN IF NOT EXISTS checked_at timestamptz,
  ADD COLUMN IF NOT EXISTS cleared_at timestamptz;

UPDATE public.absence_events
   SET checked_at = COALESCE(resolved_at, now())
 WHERE action_taken <> 'pending'
   AND checked_at IS NULL;

ALTER TABLE public.absence_events
  DROP CONSTRAINT IF EXISTS absence_events_cleared_only_if_checked_chk;

ALTER TABLE public.absence_events
  ADD CONSTRAINT absence_events_cleared_only_if_checked_chk
    CHECK (cleared_at IS NULL OR action_taken <> 'pending');

CREATE OR REPLACE FUNCTION private.set_absence_checked_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF NEW.action_taken IS DISTINCT FROM OLD.action_taken THEN
    IF NEW.action_taken = 'pending' THEN
      NEW.checked_at := NULL;
      NEW.cleared_at := NULL;
    ELSE
      NEW.checked_at := now();
    END IF;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS absence_events_set_checked_at ON public.absence_events;

CREATE TRIGGER absence_events_set_checked_at
  BEFORE UPDATE ON public.absence_events
  FOR EACH ROW EXECUTE FUNCTION private.set_absence_checked_at();
