import { updateTodayLog } from '../todayLog';

const run = async (...errors: ({ code: string } | null)[]) => {
  const rpc = jest.fn();
  errors.forEach((error) => rpc.mockResolvedValueOnce({ error }));
  const { error } = await updateTodayLog({ rpc } as never, { p_steps: 5 }, '2026-01-28');
  return { calls: rpc.mock.calls.map((c) => c[1]), error };
};

const dated = { p_steps: 5, p_log_date: '2026-01-28' };

test('sends the local date', async () => {
  expect(await run(null)).toEqual({ calls: [dated], error: null });
});

test('falls back to the old call only when the function is not found', async () => {
  expect(await run({ code: 'PGRST202' }, null)).toEqual({ calls: [dated, { p_steps: 5 }], error: null });
  expect(await run({ code: 'P0001' })).toEqual({ calls: [dated], error: { code: 'P0001' } });
});
