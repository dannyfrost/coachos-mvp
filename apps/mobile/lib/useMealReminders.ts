import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { DEFAULT_PLAN_SLOTS } from './mealSlots';
import { planReminders } from './mealReminders';

const idFor = (slotId: string) => `meal-reminder:${slotId}`;
let handlerSet = false;
// slotIds currently scheduled this run; the fixed identifier also makes a
// re-schedule after app restart replace (not duplicate) the OS-side one.
const scheduled = new Set<string>();

/**
 * Keeps local reminders in sync with which slots are logged.
 * `loggedKeys` = slot keys with a saved photo; null until first load.
 */
export function useMealReminders(loggedKeys: string[] | null) {
  const sig = loggedKeys ? [...loggedKeys].sort().join(',') : null;
  useEffect(() => {
    if (sig === null || (Platform.OS !== 'ios' && Platform.OS !== 'android')) return;
    let cancelled = false;
    (async () => {
      try {
        if (!handlerSet) {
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
        // Same permission pattern as home.tsx push registration (no token/registration here).
        const { status: existing } = await Notifications.getPermissionsAsync();
        let status = existing;
        if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
        if (status !== 'granted' || cancelled) return;

        const logged = new Set(sig ? sig.split(',') : []);
        const want = planReminders(DEFAULT_PLAN_SLOTS, logged, new Date());
        const wantIds = new Set(want.map((w) => w.slotId));
        // Cancel anything scheduled that is now logged (or past).
        for (const slot of DEFAULT_PLAN_SLOTS) {
          if (!wantIds.has(slot.key) && (scheduled.has(slot.key) || logged.has(slot.key))) {
            await Notifications.cancelScheduledNotificationAsync(idFor(slot.key));
            scheduled.delete(slot.key);
          }
        }
        for (const w of want) {
          if (cancelled || scheduled.has(w.slotId)) continue;
          const label = DEFAULT_PLAN_SLOTS.find((s) => s.key === w.slotId)?.label ?? '';
          await Notifications.scheduleNotificationAsync({
            identifier: idFor(w.slotId),
            content: { title: 'Repas à logger', body: `Pense à logger: ${label}` },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: w.fireAt },
          });
          scheduled.add(w.slotId);
        }
      } catch {
        // Reminders are best-effort.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [sig]);
}
