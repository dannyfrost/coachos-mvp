import { slotFromReminderId } from '../lib/mealReminders';

test('only meal reminder ids map to a slot', () => {
  expect(slotFromReminderId('meal-reminder:snack:2')).toBe('snack:2');
  expect(slotFromReminderId('coach-message')).toBeNull();
  expect(slotFromReminderId(undefined)).toBeNull();
});
