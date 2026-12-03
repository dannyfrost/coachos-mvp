import { DEFAULT_PLAN_SLOTS, completionCount } from '../mealSlots';

describe('completionCount', () => {
  it('counts per (meal_type, slot); two snacks stay distinct; null slot = 1', () => {
    expect(completionCount(DEFAULT_PLAN_SLOTS, [])).toEqual({ done: 0, total: 5 });
    const rows = [
      { meal_type: 'breakfast', slot: 1, photo_key: 'a' },
      { meal_type: 'snack', slot: null, photo_key: 'b' }, // legacy -> slot 1
      { meal_type: 'snack', slot: 2, photo_key: 'c' },
      { meal_type: 'lunch', slot: 1, photo_key: null }, // no photo
    ];
    expect(completionCount(DEFAULT_PLAN_SLOTS, rows).done).toBe(3);
    expect(completionCount(DEFAULT_PLAN_SLOTS, [rows[1], { meal_type: 'snack', slot: 1, photo_key: 'z' }]).done).toBe(1);
  });
});
