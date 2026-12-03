import { isBackSwipe, isHorizontalSwipe } from '../lib/swipeTabs';

test('vertical scrolling is not treated as a swipe', () => {
  expect(isHorizontalSwipe(30, 40)).toBe(false);
  expect(isHorizontalSwipe(60, 10)).toBe(true);
});

test('swipe back only on pushed screens, rightward', () => {
  expect(isBackSwipe('/messages', 90, 5)).toBe(true);
  expect(isBackSwipe('/messages', -90, 5)).toBe(false);
  expect(isBackSwipe('/meals', 90, 5)).toBe(false);
});
