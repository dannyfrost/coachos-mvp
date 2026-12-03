-- ============================================================
-- Migration: 028_meal_slots
-- Purpose:   Allow two distinct snacks per day. Snacks differ by
--            `slot` (1 or 2); breakfast/lunch/dinner always use
--            slot 1. meal_type_enum is unchanged.
-- Notes:
--   - Old key was the Postgres auto-named constraint from
--     016_meal_entries.sql: UNIQUE (client_id, log_date, meal_type)
--     => meal_entries_client_id_log_date_meal_type_key.
--   - Existing rows get slot = 1 via the column default.
--   - Idempotent: safe to re-run.
-- ============================================================

ALTER TABLE public.meal_entries
  ADD COLUMN IF NOT EXISTS slot smallint NOT NULL DEFAULT 1;

ALTER TABLE public.meal_entries
  DROP CONSTRAINT IF EXISTS meal_entries_client_id_log_date_meal_type_key;

ALTER TABLE public.meal_entries
  DROP CONSTRAINT IF EXISTS meal_entries_client_log_meal_slot_key;

ALTER TABLE public.meal_entries
  ADD CONSTRAINT meal_entries_client_log_meal_slot_key
    UNIQUE (client_id, log_date, meal_type, slot);
