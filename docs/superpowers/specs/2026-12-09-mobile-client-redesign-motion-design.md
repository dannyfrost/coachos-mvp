# Mobile client redesign: screens, logic rules and motion

Date: 2026-12-09. Status: design approved in mockups, not yet built.
Mockups (local, not committed): `.superpowers/brainstorm/1961-1796855086/content/mobile-all-v36.html` (five screens, Mid Light and Midnight) and `mobile-states-v37.html` (four extra states).

Scope: design only. No app code is changed by this document.

## 1. Screens

Tabs keep their real names: Menu, Meals, My Progress, Settings. Chat opens from the coach button on Menu and from the coach row in Settings.

1. Menu (home): big streak number, week dots, three task tiles (weigh in, meals, steps), question box, submit button.
2. Meals: the day's menu as slots in plan order (default Meal 1, Meal 2, Snack 1, Snack 2). Tapping a slot opens description box, photo tile and Send.
3. My Progress: weight change over the last 14 logs, weight line, streak, days logged this week, 7-day steps with average and total, plan row.
4. Chat with the coach: bubbles, time under each message, "Read" label, photo messages, failed send with Retry, one input bar with attach and send.
5. Settings: coach row, subscription card, About you (editable), appearance, change password, log out.

States on Menu: submit blocked, after submit, weight photo unreadable, steps unavailable.

## 2. Logic rules the design depends on

These come from reading the current app code. The design must not contradict them.

- A day counts toward the streak only when a daily log row exists. Weighing in, meals and steps alone do not. The Menu number reads "Submit today's log to make it day N" until the log is submitted.
- A day is "submitted" when the row has a weight or a question (`isDailyLogSubmitted`).
- A meal slot is done only with a photo. kcal left is computed per meal type from saved descriptions.
- Steps: phone step counter first, photo of the step count as fallback.
- Submit is blocked for paused, suspended, banned and deactivated users and for expired or overdue subscriptions.
- Weight photo: unreadable photo prompts a retake; after repeated failures typing the weight unlocks. The exact number of tries must be read from the code before building.

### Existing bug to fix first

The streak is computed from different amounts of history on each screen: Menu and Settings read the last 30 logs, My Progress reads the last 14. The same client can see different streaks. Fix: one shared loader or one shared number of days. Until then streak badges (7, 14, 30, 60) must not ship.

My Progress weight change is over the last 14 logs, so the label says "your last 14 logs", not "since you started".

## 3. Midnight palette

New dark palette, replacing the older softer-blue dark theme screen by screen.

| Token | Mid Light | Midnight |
|---|---|---|
| Header background | #2430ff | #0b0f2e |
| Sheet | #ffffff | #141a3d |
| Ink | #111634 | #eef0ff |
| Secondary text | #454a72 | #a9b0e0 |
| Tile | #eef0ff | #1f2757 |
| Tile low | #f4f5fb | #1a2149 |
| Accent | #2430ff | #7a86ff |
| Gold | #ffd23f | #ffd23f |
| Danger | #c4301f | #ff7a72 |

Wording and numbers in the mockups are placeholders. Blocked-state sentences are proposals and need the product owner's approval.

## 4. Motion spec

Tools already in the app: `react-native-reanimated` 4.1, `@shopify/react-native-skia` 2.2, `react-native-svg`, `expo-haptics` (wrapper `lib/haptics.ts`), `PressableScale`, `CompletionRing`, `Skeleton`, swipe pager. Reduce Motion is read through `useTheme().reduceMotion`.

Rules for every animation:
- Animate only transform and opacity, plus Skia drawing values. No layout animation on frequently updated lists.
- Never block input. Every animation can be interrupted by a tap.
- Reduce Motion on: replace the animation with an instant change, keep the final state, keep haptics.
- Haptics are light, one per event, never repeated.

| # | Animation | Trigger | Duration and easing | Reduce Motion |
|---|---|---|---|---|
| 1 | Menu number fill: gold rises through the big number as tasks complete | A task becomes done | 700 ms, ease-out cubic (0.2, 0.8, 0.2, 1). Fill steps: 1/3, 2/3, full. Build as a Skia text mask. | Jump to the new fill |
| 2 | Submit button pulse | Number is full and log not yet sent | Scale 1 to 1.035 and back, 1400 ms loop, stops on press or when sent. Colour changes blue to orange over 250 ms. | Orange colour, no pulse |
| 3 | Reward screen: gold screen rises, short confetti burst, then settles | Submit succeeds | Rise 450 ms ease-out (0.2, 0.9, 0.25, 1). Burst of 28 pieces, 1000 ms, fading out. Haptic success. "Back to today" slides it down in 300 ms. | Instant gold screen, no confetti |
| 4 | Meal slot open and send | Tap a slot, tap Send | Open: height and form fade 250 ms ease-out. Send: slot turns gold, check pops in 200 ms with a small spring (damping 14). Haptic light. | Instant open, instant gold |
| 5 | My Progress: weight line draws, numbers count up | Screen focus, first time per session | Line draws 800 ms ease-out. Numbers count up over 600 ms. | Final values, no draw |
| 6 | Chat: new message slides in, failed message shakes | Message added, send fails | Slide 8 px and fade 200 ms. Failed bubble shakes 3 times, 4 px, 240 ms total. Haptic error. | Fade only, no shake |
| 7 | Midnight switch cross-fade | Appearance toggle | 300 ms colour interpolation of theme tokens | Instant switch |
| 8 | Press feedback (existing) | Any tile or button press | Scale to 0.97, 120 ms. Keep the current `PressableScale`. | Keep, it is not decorative |
| 9 | Tab change (existing) | Tap or swipe | Keep the current swipe pager and haptic. | Keep |

## 5. Build order

1. Fix the streak history bug so all three screens use the same data and number of days.
2. Add the Midnight palette to `lib/design-system.tsx` next to the existing theme.
3. Menu, then Meals, then My Progress, then Chat, then Settings. One screen per commit on `feat/midnight-meals`.
4. Add the motion items per screen as that screen is built.
5. Test each screen on a real device build in both themes, with Reduce Motion on and off.

## 6. Open questions

- Exact tries before typing the weight unlocks.
- Final wording for each blocked status.
- Whether chat keeps ticks or moves to the "Read" label.
- Whether streak badges ship once the history bug is fixed.
