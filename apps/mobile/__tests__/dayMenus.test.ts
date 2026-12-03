import { autoIndex, parseDayMenus, shuffleIndex, slotsInMenuOrder, splitLine } from '../lib/dayMenus';
import { DEFAULT_PLAN_SLOTS } from '../lib/mealSlots';

test('valid menus parse and lines are trimmed', () => {
  expect(parseDayMenus({ dayMenus: [{ name: ' Day A ', slots: { 'lunch:1': [' 100g riz '] } }] })).toEqual([
    { name: 'Day A', slots: { 'lunch:1': ['100g riz'] } },
  ]);
});

test('bad content is ignored', () => {
  expect(parseDayMenus(null)).toEqual([]);
  expect(parseDayMenus({ dayMenus: [{ name: '', slots: {} }, { name: 'A', slots: { 'lunch:1': [3, ' '] } }] })).toEqual([]);
});

test('auto rotates daily and shuffle never repeats the current menu', () => {
  expect((autoIndex('2026-12-04', 7) - autoIndex('2026-12-03', 7) + 7) % 7).toBe(1);
  for (const r of [0, 0.5, 0.999]) expect(shuffleIndex(2, 4, r)).not.toBe(2);
});

test('amounts are split out and slots follow eating order', () => {
  expect(splitLine('150g yaourt')).toEqual({ qty: '150 g', food: 'Yaourt' });
  expect(splitLine('3 œufs')).toEqual({ qty: '× 3', food: 'Œufs' });
  expect(splitLine('Salade')).toEqual({ qty: '', food: 'Salade' });
  expect(slotsInMenuOrder(DEFAULT_PLAN_SLOTS).map((s) => s.key)).toEqual(['snack:1', 'lunch:1', 'dinner:1', 'snack:2']);
});
