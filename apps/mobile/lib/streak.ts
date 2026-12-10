import { isDailyLogSubmitted } from './dailyLogReminders';
import { computeStreak, getTodayISO } from './stats';

// One lookback for every screen, so Menu, My Progress and Settings show the same number.
export const STREAK_LOOKBACK_LOGS = 400;

type LogRow = { log_date: string; weight: number | null; questions: string | null };

// Steps auto-sync creates today's row on its own, so only submitted rows count.
export const submittedLogDates = (rows: LogRow[]) =>
  rows.filter((r) => isDailyLogSubmitted(r)).map((r) => r.log_date);

// Any supabase-js client fits; the chained builder type is too deep to spell out here.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Client = { from: (table: string) => any };

/** Streak for a client, or null when the read fails (callers keep their previous value). */
export async function fetchStreak(
  supabase: Client,
  clientId: string,
  todayISO: string = getTodayISO()
): Promise<number | null> {
  const { data, error } = await supabase
    .from('daily_logs')
    .select('log_date, weight, questions')
    .eq('client_id', clientId)
    .order('log_date', { ascending: false })
    .limit(STREAK_LOOKBACK_LOGS);
  if (error || !Array.isArray(data)) return null;
  return computeStreak(submittedLogDates(data as LogRow[]), todayISO);
}

export type WeekDot = { date: string; submitted: boolean; isToday: boolean };

/** Last 7 calendar days ending today, oldest first, for the Menu week dots. */
export function weekDots(rows: LogRow[], todayISO: string = getTodayISO()): WeekDot[] {
  const done = new Set(submittedLogDates(rows));
  const [y, m, d] = todayISO.split('-').map(Number);
  const out: WeekDot[] = [];
  for (let i = 6; i >= 0; i--) {
    const dt = new Date(Date.UTC(y, m - 1, d - i));
    const date = dt.toISOString().slice(0, 10);
    out.push({ date, submitted: done.has(date), isToday: i === 0 });
  }
  return out;
}
