import { useEffect, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { DAILY_LOG_IDS, planDailyLogReminders } from './dailyLogReminders';
import { getTodayISO } from './stats';
import { ensureNotificationHandler } from './useMealReminders';

const supported = Platform.OS === 'ios' || Platform.OS === 'android';
let askedPermission = false;
// Serialized so a logout cancel always lands after any in-flight sync.
let queue: Promise<void> = Promise.resolve();
const enqueue = (job: () => Promise<void>) => {
  queue = queue.then(job).catch(() => {}); // Reminders are best-effort.
  return queue;
};

export function cancelDailyLogReminders() {
  if (!supported) return Promise.resolve();
  return enqueue(async () => {
    for (const id of DAILY_LOG_IDS) {
      await Notifications.cancelScheduledNotificationAsync(id);
      await Notifications.dismissNotificationAsync(id);
    }
  });
}

/**
 * `submittedDay` = local date of the submitted log, null if today's is not
 * submitted, undefined until the logs have loaded.
 */
export function useDailyLogReminder(submittedDay: string | null | undefined) {
  const [resumes, setResumes] = useState(0);
  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => {
      if (s === 'active') setResumes((n) => n + 1);
    });
    return () => sub.remove();
  }, []);

  // Local date as an effect dep: a new day re-runs the sync.
  const today = getTodayISO();
  useEffect(() => {
    if (submittedDay === undefined || !supported) return;
    let cancelled = false;
    enqueue(async () => {
      if (cancelled) return;
      ensureNotificationHandler();
      let { status } = await Notifications.getPermissionsAsync();
      // Ask once per process: a permission prompt can itself fire an app resume.
      if (status !== 'granted' && !askedPermission) {
        askedPermission = true;
        status = (await Notifications.requestPermissionsAsync()).status;
      }
      if (status !== 'granted' || cancelled) return;

      const submitted = submittedDay === today;
      const want = planDailyLogReminders(submitted, new Date());
      for (const id of DAILY_LOG_IDS) {
        const next = want.find((w) => w.id === id);
        if (!next) {
          await Notifications.cancelScheduledNotificationAsync(id);
        } else {
          await Notifications.scheduleNotificationAsync({
            identifier: id,
            content: { title: "Today's log", body: "Log your weight and steps, then submit today's log." },
            trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: next.fireAt },
          });
        }
        // Clear a reminder already sitting in the tray once the log is in.
        if (submitted) await Notifications.dismissNotificationAsync(id);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [submittedDay, today, resumes]);
}
