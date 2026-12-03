# Plan — Midnight theme + Meals plan-display feature (mobile)

Target: `apps/mobile` (Expo SDK 54, expo-router v6, RN 0.81) + one prod migration + one web route reuse. Live production app (`coachos-mvp-prod`, project `brebbnsxjgvjisbqkcbc`). Branch `feat/midnight-meals`.

## Context

CoachOS client mobile app. Coach (Ayoub) prescribes a diet plan delivered as an image/PDF (story-format, French, per day: Snack / Meal / Meal / Snack = 2 meals + 2 snacks, grams, no calories). The client app must display that plan in the Meals tab and let the client log each of the 4 slots by submitting a photo. Tracker = meals-completed count ("X of 4"), NOT calories (calories deferred to a future home-ring swipe widget). Also: retheme to a "Midnight" dark-glass look with a "Mid Light" light variant, chosen by a Settings toggle.

Ground truth (recon): theme is OS-only today (`lib/design-system.tsx:152` `useTheme` reads `useColorScheme()`; `lightTheme:73`, `darkTheme:108`). Meals tab already exists (`app/(client)/meals.tsx`, per-meal photo log + kcal budget) — this EXTENDS it. Plan file reachable via `apps/web/app/api/plans/download-url` (used in `report.tsx:147`), opens externally today. meal_entries enum `{breakfast,lunch,dinner,snack}` with `UNIQUE(client_id,log_date,meal_type)` → only one snack/day today. No local notifications anywhere.

## Global Constraints

- **Never regress**: every screen consumes `const T = useTheme()` + `makeStyles(T)` memoized on `[T]`. Keep that pattern; do not rename theme tokens that screens read.
- Each task ends with `cd apps/mobile && npx tsc --noEmit` clean and `npm test` (jest-expo) green. New pure logic in `lib/*` gets ONE unit test in `lib/__tests__/` (asserts, no new framework). No component-render tests (none exist).
- No new npm deps unless the task names one. Installed and usable: `@react-native-async-storage/async-storage` 2.2.0, `expo-notifications` ~0.32.17, `expo-camera`, `expo-image-manipulator`, `react-native-svg`, `expo-blur`, `expo-haptics`.
- Photo upload path contract is fixed: `${coachId}/${userId}/${filename}`, via POST `${API_BASE}/api/storage/signed-upload-url`. Reuse the existing mobile helper, do not reinvent.
- Commits path-scoped to `apps/mobile/`, `apps/web/`, `supabase/migrations/`, `docs/plans/`. Do not commit `QA_BUGS.md`, `QA_RESULTS.md`, or `tools/**/__pycache__`.
- Prod DB migration is applied by the CONTROLLER (human-gated), not a subagent. A migration task only WRITES the file and verifies it via a BEGIN…ROLLBACK transaction.

## Task 1 — Theme infra + Midnight / Mid Light palettes + Settings toggle

Make the app theme user-selectable and restyle both themes.

- `lib/design-system.tsx`: restyle `darkTheme` to the **Midnight** palette and `lightTheme` to the **Mid Light** palette (values below). Keep ALL existing token KEYS in `ThemeTokens` (`30-65`); only change their values. Keep `glassTint` correct per theme (`'dark'` for Midnight, `'light'` for Mid Light).
- New `lib/themePreference.ts`: pure module. `type ThemePref = 'system' | 'light' | 'dark'`. `resolveScheme(pref, osScheme): 'light'|'dark'` — `pref==='system' ? (osScheme ?? 'light') : pref`. Storage key constant `THEME_PREF_KEY = 'coachos.themePref'`. Unit test `lib/__tests__/themePreference.test.ts` covering the 3 prefs × {light,dark,null os}.
- New `lib/ThemeContext.tsx`: React context + `ThemeProvider` that loads the stored pref from AsyncStorage on mount (default `'system'`), exposes `{ pref, setPref }`, persists on change (try/catch). 
- `lib/design-system.tsx` `useTheme()` (`152-184`): read the context pref; compute `scheme = resolveScheme(pref, useColorScheme())`; keep the existing reduceTransparency/reduceMotion wiring. If no provider is mounted (context default), fall back to OS scheme so nothing breaks.
- `app/(client)/_layout.tsx`: wrap the tree in `<ThemeProvider>`.
- Settings screen (`app/(client)/settings.tsx`): add a "Appearance" row — a 3-way control (System / Mid Light / Midnight) calling `setPref`. Match the screen's existing control styling.

**Midnight palette** (restyle `darkTheme`): `screenBg:'#0a111d'`, wash `['#0a111d','#0e1a2c']`, `cardFill:'rgba(255,255,255,0.055)'`, `cardBorder:'rgba(255,255,255,0.10)'`, `glassFill:'rgba(14,22,36,0.60)'`, `glassBorder:'rgba(255,255,255,0.10)'`, `glassSolid:'#0e1624'`, `glassTint:'dark'`, accent/primary `'#4f9bf0'`, onPrimary `'#06101f'`, text `'#e9f0fa'`, muted `'#8ca0bc'`, success `'#4fd39a'`, amber `'#f0c054'`, red `'#ff7a72'`. Keep any other existing keys; derive missing ones sensibly from these.
**Mid Light palette** (restyle `lightTheme`): `screenBg:'#eef3fb'`, wash `['#eef3fb','#e3ecf8']`, `cardFill:'rgba(255,255,255,0.72)'`, `cardBorder:'rgba(20,40,70,0.10)'`, `glassFill:'rgba(255,255,255,0.72)'`, `glassBorder:'rgba(20,40,70,0.10)'`, `glassSolid:'#ffffff'`, `glassTint:'light'`, accent/primary `'#1f6fd0'`, onPrimary `'#ffffff'`, text `'#132033'`, muted `'#5c6b82'`, success `'#0f7a52'`, amber `'#9a5a00'`, red `'#d14b43'`.

## Task 2 — Migration: independent snacks (write + verify only; controller applies to prod)

Allow two distinct snacks per day.

- New `supabase/migrations/028_meal_slots.sql`: add `slot smallint NOT NULL DEFAULT 1` to `meal_entries`; drop the old `UNIQUE(client_id,log_date,meal_type)`; add `UNIQUE(client_id,log_date,meal_type,slot)`. Idempotent-safe guards (`IF NOT EXISTS` / `DROP CONSTRAINT IF EXISTS`). Keep the `meal_type` enum unchanged (snacks differ by `slot`, meals use slot 1).
- Update every upsert that targets the old conflict key to `(client_id,log_date,meal_type,slot)`: `app/(client)/home.tsx` meal upsert (`~1385-1398`) and `app/(client)/meals.tsx` `handleSaveMeal` (`~270-404`). Non-snack meals pass `slot:1`.
- Check `supabase/migrations/010_rpc_functions.sql` `update_today_log` for any meal-count/meal_entries logic that assumes one snack; if present, note it in the report for the controller (do NOT alter the RPC unless it writes meal_entries directly).
- Verify the migration with a `BEGIN; <migration>; <insert two snacks slot 1+2>; ROLLBACK;` transaction against prod and paste the result in the report. **Do not COMMIT. Do not apply.**

## Task 3 — Meals tab: in-app plan viewer + "X of 4" tracker + 2 snack slots + park kcal

Depends on Task 2 slot model.

- `app/(client)/meals.tsx`: 
  - Fetch the active meal plan's file the way `report.tsx:147-178` does (POST `${API_BASE}/api/plans/download-url {plan_id}` → signed URL). Render it **in-app**: if `content_type` is an image, show it in a tappable `<Image>` (tap → full-screen overlay). If PDF, keep the external `Linking.openURL` fallback with a clear "Open PDF" button (no PDF lib — do not add one).
  - Replace the kcal-left bar (`~457-476`) with a **completion tracker**: 4 slots = breakfast(slot1)/lunch(slot1)/dinner(slot1)/snack(slot1)+snack(slot2) per the coach's shape; reuse `components/CompletionRing.tsx` with `done`=photos submitted, `total`=slots in today's plan. Show "X of 4 logged".
  - Support **two snacks**: render Snack 1 / Snack 2 as separate rows, each logging to `meal_type:'snack'` with `slot:1` / `slot:2`.
  - **Slot-aware reads**: any state hydration that loads `meal_entries` by `meal_type` must NOT collapse the two snack rows — key/group by `(meal_type, slot)`, not `meal_type` alone, in both `meals.tsx` and `home.tsx` (home's "today's meals" strip + completion `tasks`). A single `snack` row must still map to slot 1.
  - **Park kcal**: keep `lib/mealBudget.ts` and its import but stop rendering kcal budget UI (comment the JSX with `// parked: calorie tracker — future home-ring swipe widget`, do not delete). No kcal numbers visible.
  - Keep the existing photo-upload flow intact (gallery picker + signed-upload-url). 

## Task 4 — Local meal reminders

- New `lib/mealReminders.ts`: pure scheduling logic — given today's slots + which are logged + reminder times, return the list of `{slotId, fireAt}` to schedule. Default times: breakfast 09:00, lunch 13:00, dinner 20:00, snack1 11:00, snack2 17:00 (local). Unit test.
- Wire into `meals.tsx` (or a small effect): on load/focus, `Notifications.setNotificationHandler` once, request permission (reuse existing permission pattern from `home.tsx:346-381` — do not duplicate push registration), `scheduleNotificationAsync` for each unlogged slot, and cancel a slot's scheduled reminder when it gets logged. Title/body in French to match plans (e.g. "Pense à logger ton repas").
- No server/cron changes.

## Task 5 — Coach web: render the second snack (slot-aware)

The migration makes two snack rows per day possible; the coach web client-file must show both. Required before the feature ships.

- `apps/web/app/(coach)/clients/[id]/_components/ClientProfileClient.tsx` (~449-455): the meal timeline does `dayEntries.find(e => e.meal_type === mType)` inside `MEAL_ORDER.map`, so a second snack (slot 2) is invisible. Change so snacks render per row: for `meal_type==='snack'` show every matching row (slot 1 and slot 2) as separate entries labeled "Snack 1"/"Snack 2"; non-snacks unchanged. Key each rendered row by `entry.id`, not `mType`.
- `apps/web/app/(coach)/clients/[id]/page.tsx` (~90, ~181-187): add `slot` to the `meal_entries` select and to the mapped props; add `slot` to `MealEntryData` (`ClientProfileClient.tsx:72`). Order snacks by slot.
- No schema or RPC change. `apps/web`: `npx tsc --noEmit` clean (or `pnpm` equiv used by the repo); no new deps. Commit path-scoped to `apps/web/`.

## Done

All tasks reviewed clean → controller applies migration 028 to prod (verified) → `tsc`+`jest` green on branch → hand back for device QA. Do not deploy or merge without human go.
