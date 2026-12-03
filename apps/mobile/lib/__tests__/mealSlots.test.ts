import { DEFAULT_PLAN_SLOTS, completionCount, parsePlanSlots } from '../mealSlots';

describe('completionCount', () => {
  it('counts per (meal_type, slot); two snacks stay distinct; null slot = 1', () => {
    expect(completionCount(DEFAULT_PLAN_SLOTS, [])).toEqual({ done: 0, total: 4 });
    const rows = [
      { meal_type: 'lunch', slot: 1, photo_key: 'a' },
      { meal_type: 'snack', slot: null, photo_key: 'b' }, // legacy -> slot 1
      { meal_type: 'snack', slot: 2, photo_key: 'c' },
      { meal_type: 'dinner', slot: 1, photo_key: null }, // no photo
    ];
    expect(completionCount(DEFAULT_PLAN_SLOTS, rows).done).toBe(3);
    expect(completionCount(DEFAULT_PLAN_SLOTS, [rows[1], { meal_type: 'snack', slot: 1, photo_key: 'z' }]).done).toBe(1);
  });
});

describe('parsePlanSlots', () => {
  const ok = { meal_type: 'breakfast', slot: 1, label: 'Petit-déj' };
  it('parses a valid array in order with keys', () => {
    const r = parsePlanSlots({ mealSlots: [ok, { meal_type: 'snack', slot: 2, label: 'Collation 2' }] });
    expect(r).toEqual([
      { key: 'breakfast:1', ...ok },
      { key: 'snack:2', meal_type: 'snack', slot: 2, label: 'Collation 2' },
    ]);
  });
  it('returns null for missing, empty, or garbage', () => {
    for (const c of [null, undefined, 'x', {}, { mealSlots: [] }, { mealSlots: 'a' }, { mealSlots: [{ meal_type: 'brunch', slot: 1, label: 'x' }] }])
      expect(parsePlanSlots(c)).toBeNull();
  });
  it('drops invalid items', () => {
    const r = parsePlanSlots({
      mealSlots: [ok, { meal_type: 'lunch', slot: 0, label: 'a' }, { meal_type: 'lunch', slot: 1.5, label: 'a' }, { meal_type: 'lunch', slot: 1, label: ' ' }, null],
    });
    expect(r?.map((x) => x.key)).toEqual(['breakfast:1']);
  });
  it('de-dupes (meal_type, slot) keeping first', () => {
    const r = parsePlanSlots({ mealSlots: [ok, { ...ok, label: 'dup' }] });
    expect(r).toHaveLength(1);
    expect(r![0].label).toBe('Petit-déj');
  });
});
