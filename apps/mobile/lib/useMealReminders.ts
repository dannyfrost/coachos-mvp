import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import type { PlanSlot } from './mealSlots';
import { planReminders, REMINDER_PREFIX } from './mealReminders';

const idFor = (slotId: string) => `${REMINDER_PREFIX}${slotId}`;
let handlerSet = false;

/** One foreground handler shared by every local reminder (and server pushes). */
export function ensureNotificationHandler() {
  if (handlerSet) return;
  handlerSet = true;
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowBanner: true,
      shouldShowList: true,
      shouldPlaySound: false,
      shouldSetBadge: false,
    }),
  });
}

/**
 * Keeps local reminders in sync with which slots are logged.
 * `slots` = the client's active plan slots (slots with no default time are skipped).
 * `loggedKeys` = slot keys with a saved photo; null until first load.
 */
export function useMealReminders(slots: PlanSlot[], loggedKeys: string[] | null) {
  const sig = loggedKeys ? [...loggedKeys].sort().join(',') : null;
  const slotSig = slots.map((s) => `${s.key}=${s.label}`).join('|');
  // Local date as an effect dep: a new day re-runs the sync even if sig is unchanged.
  const day = new Date().toDateString();
  useEffect(() => {
    if (sig === null || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return;
    let cancelled = false;
    (async () => {
      try {
        ensureNotificationHandler();
        // Same permission pattern as home.tsx push registration (no token/registration here).
        const { status: existing } = await Notifications.getPermissionsAsync();
        let status = existing;
        if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
        if (status !== 'granted' || cancelled) return;

        const logged = new Set(sig ? sig.split(',') : []);
        const want = planReminders(slots, logged, new Date());
        const wantIds = new Set(want.map((w) => w.slotId));
        // Cancel logged/past slots. Scheduling uses a fixed identifier, so re-running replaces (never stacks).
        for (const slot of slots) {
          if (!wantIds.has(slot.key)) {
            await Notifications.cancelScheduledNotificationAsync(idFor(slot.key));
          }
        }
        for (const w of want) {
          if (cancelled) continue;
          const label = slots.find((s) => s.key === w.slotId)?.label ?? '';
          await Notifications.scheduleNotificationAsync({
            identifier: idFor(w.slotId),
            content: { title: 'Repas à logger', body: `Pense à logger : ${label}` },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: w.fireAt },
          });
        }
      } catch {
        // Reminders are best-effort.
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sig, slotSig, day]);
}
