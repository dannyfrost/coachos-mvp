import { DAILY_LOG_IDS, isDailyLogSubmitted, planDailyLogReminders } from '../dailyLogReminders';

describe('planDailyLogReminders', () => {
  const noon = new Date(2026, 0, 28, 12, 0, 0);

  it('schedules today plus the next 7 days at 20:00 local, across a month end', () => {
    const r = planDailyLogReminders(false, noon);
    expect(r.map((x) => x.id)).toEqual(DAILY_LOG_IDS);
    expect(r[0].fireAt).toEqual(new Date(2026, 0, 28, 20, 0, 0));
    expect(r[7].fireAt).toEqual(new Date(2026, 1, 4, 20, 0, 0));
  });

  it('skips only today when submitted or past 20:00', () => {
    const rest = DAILY_LOG_IDS.slice(1);
    expect(planDailyLogReminders(true, noon).map((x) => x.id)).toEqual(rest);
    expect(planDailyLogReminders(false, new Date(2026, 0, 28, 20, 0, 0)).map((x) => x.id)).toEqual(rest);
  });
});

test('auto-synced steps alone do not count as submitted', () => {
  expect(isDailyLogSubmitted(null)).toBe(false);
  expect(isDailyLogSubmitted({ weight: null, questions: ' ' })).toBe(false);
  expect(isDailyLogSubmitted({ weight: 80, questions: null })).toBe(true);
  expect(isDailyLogSubmitted({ weight: null, questions: 'hi' })).toBe(true);
});
