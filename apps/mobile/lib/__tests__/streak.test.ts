import { weekDots, fetchStreak, STREAK_LOOKBACK_LOGS, submittedLogDates } from '../streak';

const row = (log_date: string, weight: number | null = 72, questions: string | null = null) => ({ log_date, weight, questions });

const fakeClient = (result: { data: unknown; error: unknown }) => {
  const calls: { limit?: number } = {};
  const client = {
    from: () => ({
      select: () => ({
        eq: () => ({
          order: () => ({
            limit: (n: number) => {
              calls.limit = n;
              return Promise.resolve(result);
            },
          }),
        }),
      }),
    }),
  };
  return { client, calls };
};

describe('submittedLogDates', () => {
  it('drops steps-only rows', () => {
    expect(submittedLogDates([row('2026-12-08'), row('2026-12-07', null, null)])).toEqual(['2026-12-08']);
  });
  it('keeps a question-only row', () => {
    expect(submittedLogDates([row('2026-12-08', null, 'rice ok?')])).toEqual(['2026-12-08']);
  });
});

describe('fetchStreak', () => {
  it('counts a streak longer than the old 14 and 30 row limits', async () => {
    const rows = Array.from({ length: 45 }, (_, i) => {
      const d = new Date(Date.UTC(2026, 11, 8 - i));
      return row(d.toISOString().slice(0, 10));
    });
    const { client, calls } = fakeClient({ data: rows, error: null });
    expect(await fetchStreak(client, 'u1', '2026-12-08')).toBe(45);
    expect(calls.limit).toBe(STREAK_LOOKBACK_LOGS);
  });

  it('a steps-only row for today does not extend the streak', async () => {
    const { client } = fakeClient({ data: [row('2026-12-08', null, null), row('2026-12-07'), row('2026-12-06')], error: null });
    expect(await fetchStreak(client, 'u1', '2026-12-08')).toBe(2);
  });

  it('returns null on a read error', async () => {
    const { client } = fakeClient({ data: null, error: { message: 'x' } });
    expect(await fetchStreak(client, 'u1', '2026-12-08')).toBeNull();
  });
});

describe('weekDots', () => {
  it('returns 7 days ending today; only submitted days are marked', () => {
    const dots = weekDots(
      [
        { log_date: '2026-12-09', weight: 80, questions: null },
        { log_date: '2026-12-08', weight: null, questions: null },
        { log_date: '2026-12-03', weight: null, questions: 'ok' },
      ],
      '2026-12-09'
    );
    expect(dots.map((d) => d.date)[0]).toBe('2026-12-03');
    expect(dots).toHaveLength(7);
    expect(dots.filter((d) => d.submitted).map((d) => d.date)).toEqual(['2026-12-03', '2026-12-09']);
    expect(dots[6].isToday).toBe(true);
  });
});
