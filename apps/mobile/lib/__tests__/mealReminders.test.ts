import { DEFAULT_PLAN_SLOTS } from '../mealSlots';
import { planReminders } from '../mealReminders';

describe('planReminders', () => {
  const now = new Date(2026, 0, 5, 12, 0, 0); // local 12:00
  it('omits logged + past slots, keeps future unlogged with correct fireAt', () => {
    const r = planReminders(DEFAULT_PLAN_SLOTS, new Set(['dinner:1']), now);
    // snack:1 11:00 is past, dinner logged -> lunch 13:00 + snack:2 17:00
    expect(r.map((x) => x.slotId)).toEqual(['lunch:1', 'snack:2']);
    expect(r[0].fireAt).toEqual(new Date(2026, 0, 5, 13, 0, 0));
    expect(r[1].fireAt).toEqual(new Date(2026, 0, 5, 17, 0, 0));
  });

  it('next day schedules lunch again (no carried-over state)', () => {
    const day2 = new Date(2026, 0, 6, 0, 5, 0);
    expect(planReminders(DEFAULT_PLAN_SLOTS, new Set(), day2).map((x) => x.slotId)).toContain('lunch:1');
  });

  it('uses a custom shape and skips slots with no default time', () => {
    const slots = [
      { key: 'breakfast:1', meal_type: 'breakfast' as const, slot: 1, label: 'B' },
      { key: 'lunch:1', meal_type: 'lunch' as const, slot: 1, label: 'L' },
      { key: 'snack:3', meal_type: 'snack' as const, slot: 3, label: 'S3' },
    ];
    const r = planReminders(slots, new Set(), new Date(2026, 0, 5, 8, 0, 0));
    expect(r.map((x) => x.slotId)).toEqual(['breakfast:1', 'lunch:1']);
  });
});
