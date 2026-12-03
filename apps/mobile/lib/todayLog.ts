import type { createMobileSupabaseClient } from '@coaching/supabase/mobile';

type Client = ReturnType<typeof createMobileSupabaseClient>;
type Args = {
  p_weight?: number;
  p_steps?: number;
  p_questions?: string;
  p_weight_photo_key?: string;
};

/** Writes the log for the phone's local date, not the database's UTC date. */
export async function updateTodayLog(supabase: Client, args: Args, localDate: string) {
  const result = await supabase.rpc('update_today_log', { ...args, p_log_date: localDate });
  // PGRST202 = function not found: migration 033 is not applied yet.
  if (result.error?.code !== 'PGRST202') return result;
  return supabase.rpc('update_today_log', args);
}
