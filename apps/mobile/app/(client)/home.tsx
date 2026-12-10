import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  ActionSheetIOS,
  Alert,
  Linking,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import * as Notifications from 'expo-notifications';
import Constants from 'expo-constants';
import { router, useFocusEffect } from 'expo-router';
import Reanimated, { Easing, FadeIn, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming, cancelAnimation } from 'react-native-reanimated';
import { createMobileSupabaseClient } from '@coaching/supabase/mobile';
import {
  Theme,
  useTheme,
  fontFamily,
  initialsOf,
  TAB_BAR_CLEARANCE,
} from '../../lib/design-system';
import { SkeletonGroup } from '../../components/Skeleton';
import { notify, Haptics } from '../../lib/haptics';
import {
  MealType,
  PlanMealBudget,
  computeKcalLeft,
  parsePlanMealBudget,
  mealKcalMap,
  mealCap,
} from '../../lib/mealBudget';
import { rowSlot } from '../../lib/mealSlots';
import {
  getTodayISO,
  getYesterdayISO,
} from '../../lib/stats';
import { fetchStreak, weekDots, type WeekDot } from '../../lib/streak';
import { updateTodayLog } from '../../lib/todayLog';
import { initialStepsOcrState, reduceStepsOcrState } from '../../lib/stepsOcrState';
import {
  isHealthConnectAvailable,
  hasStepsPermission as hasHealthConnectStepsPermission,
  requestStepsPermission as requestHealthConnectStepsPermission,
  readTodaySteps as readHealthConnectSteps,
} from '../../lib/stepsHealthConnect';
import { decideStepsSync } from '../../lib/stepsSync';
import { getStepCollectionSupport } from '../../lib/stepsCapability';
import { readTodaySteps as readDeviceCounterSteps } from '../../lib/stepsNativeCounter';
import { isManualOverrideActiveToday } from '../../lib/stepsManualOverride';
import { registerStepsBackgroundTask } from '../../lib/stepsBackgroundTask';
import {
  initialWeightOcrState,
  reduceWeightOcrState,
  WEIGHT_PHOTO_MAX_ATTEMPTS,
} from '../../lib/weightOcrState';
import { weightSubmitError } from '../../lib/weightEvidence';
import { isDailyLogSubmitted } from '../../lib/dailyLogReminders';
import { cancelDailyLogReminders, useDailyLogReminder } from '../../lib/useDailyLogReminder';
import BlockedBanner from '../../components/BlockedBanner';
import PerfectDay from '../../components/PerfectDay';
import { blockedMessage } from '../../lib/submitBlock';
import TaskTiles from '../../components/TaskTiles';
import StreakHero from '../../components/StreakHero';
import WeightCaptureCamera from '../../components/WeightCaptureCamera';

type DailyLogRow = {
  client_id: string;
  coach_id: string;
  created_at: string;
  id: string;
  log_date: string;
  questions: string | null;
  steps: number | null;
  weight: number | null;
  weight_photo_key: string | null;
};

type MessagePreview = {
  id: string;
  content: string;
  sender_id: string;
  recipient_id: string;
  created_at: string;
  read_at: string | null;
};

type UserStatus = 'pending' | 'active' | 'paused' | 'suspended' | 'banned' | 'deactivated';
type SubStatus = 'active' | 'expired' | 'overdue';

type TodayLogArgs = {
  p_steps?: number;
  p_weight?: number;
  p_questions?: string;
  p_weight_photo_key?: string;
};

const API_BASE = process.env.EXPO_PUBLIC_API_BASE_URL ?? '';

// Word after the client's name. Null until the status loads: "on track" is a
// claim, not a safe default for "unknown".
function getStatusWord(
  userStatus: UserStatus | null,
  subStatus: SubStatus | null,
): string | null {
  if (!userStatus) return null;
  if (userStatus !== 'active') return userStatus;
  if (subStatus === 'expired' || subStatus === 'overdue') return subStatus;
  return 'on track';
}

function isSubmitBlocked(
  userStatus: UserStatus | null,
  subStatus: SubStatus | null,
): boolean {
  if (!userStatus) return false;
  if (userStatus === 'paused') return true;
  if (
    userStatus === 'deactivated' ||
    userStatus === 'suspended' ||
    userStatus === 'banned'
  )
    return true;
  if (subStatus === 'expired' || subStatus === 'overdue') return true;
  return false;
}

export default function HomeScreen() {
  const T = useTheme();
  const styles = useMemo(() => makeStyles(T), [T]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);

  const [clientFullName, setClientFullName] = useState('');
  const [coachName, setCoachName] = useState('Coach');
  const [coachInitials, setCoachInitials] = useState('C');
  const [userStatus, setUserStatus] = useState<UserStatus | null>(null);
  const [subStatus, setSubStatus] = useState<SubStatus | null>(null);
  const [coachId, setCoachId] = useState<string | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [session, setSession] = useState<{ access_token: string } | null>(null);

  const [todayLog, setTodayLog] = useState<DailyLogRow | null>(null);
  const [yesterdayLog, setYesterdayLog] = useState<DailyLogRow | null>(null);
  const [streak, setStreak] = useState(0);
  const streakReqRef = useRef(0); // latest-wins guard for overlapping streak fetches
  const [weekDotsData, setWeekDotsData] = useState<WeekDot[]>(() => weekDots([]));
  // Separate from todayLog, which a failed refetch nulls: that must not re-arm today's reminder.
  const [submittedDay, setSubmittedDay] = useState<string | null | undefined>(undefined);
  useDailyLogReminder(submittedDay);
  const [latestMessage, setLatestMessage] = useState<MessagePreview | null>(null);

  const [steps, setSteps] = useState('');
  const [weight, setWeight] = useState('');
  const [questions, setQuestions] = useState('');

  const [weightOcrState, setWeightOcrState] = useState(initialWeightOcrState);
  const [weightOcrBusy, setWeightOcrBusy] = useState(false);
  // Camera permission was denied — weight still needs a photo, so this
  // drives a recovery hint (open Settings / pick from library) rather
  // than unlocking manual entry. Set by handleWeightGalleryPress; the guided
  // camera (WeightCaptureCamera) shows its own grant prompt.
  const [weightCameraDenied, setWeightCameraDenied] = useState(false);
  // Guided scale-photo camera (focus box + live quality gate + ML Kit hint).
  const [weightCamOpen, setWeightCamOpen] = useState(false);
  // Weight photo key already stored on today's server row (when editing
  // an entry logged earlier). Counts as existing evidence so re-saving
  // the same day's weight doesn't demand a fresh photo.
  const [existingWeightPhotoKey, setExistingWeightPhotoKey] = useState<string | null>(null);
  // Photo uploaded at capture time so the server can read it (see runWeightOcr).
  // Reused at save so the photo is not uploaded a second time.
  const [uploadedWeightKey, setUploadedWeightKey] = useState<string | null>(null);
  const [stepsSyncUnavailable, setStepsSyncUnavailable] = useState(false);
  const [stepsSyncError, setStepsSyncError] = useState(false);
  // Why no Health Connect value is available — drives honest fallback copy so
  // a device that CAN'T auto-track steps reads differently from a transient
  // "no data yet". Never a successful-zero: a null read never writes a value.
  const [stepsReason, setStepsReason] = useState<
    'unsupported' | 'permission_denied' | 'no_data' | 'error' | null
  >(null);
  const [stepsOcrState, setStepsOcrState] = useState(initialStepsOcrState);
  const [stepsOcrBusy, setStepsOcrBusy] = useState(false);
  // Which tier actually produced the current value — client-side only,
  // never persisted (no DB/RPC change). Lets a later, lower-trust tier
  // know not to clobber a value a higher-trust tier already set.
  const [stepsSource, setStepsSource] = useState<
    'health_connect' | 'device_counter' | 'ocr' | null
  >(null);
  const [weightSource, setWeightSource] = useState<'health_connect' | 'ocr' | null>(null);
  // True only for the most recent weight-OCR attempt that was skipped
  // (never even sent to ML Kit) because the picked photo's pixel
  // dimensions were below MIN_OCR_DIMENSION — the confirmed real-world
  // failure mode was a 309x302 image, ~10x smaller than a real phone
  // photo, which no OCR engine can read reliably. Lets the retake/manual
  // banners give a specific, actionable message instead of the generic
  // "couldn't read the number" for this one diagnosable case.
  const [weightPhotoTooSmall, setWeightPhotoTooSmall] = useState(false);
  // Guards BOTH the automatic (tab-focus) and manual (refresh button) sync
  // paths against running concurrently — the button's `disabled` prop alone
  // only blocks a second MANUAL tap; it doesn't see an in-flight automatic
  // sync, so two calls could otherwise race and both write to the server.
  const stepsSyncInFlightRef = useRef(false);
  // Monotonic id for weight-OCR runs: a late callback from a superseded
  // run (or one that finished after the user started typing) must not
  // overwrite the field. Each run captures the current id at start and
  // only applies its result if it's still the latest.
  const weightOcrRunIdRef = useRef(0);

  // Home only reads meals; the Meals tab writes them.
  const [meals, setMeals] = useState<{ described: MealType[]; any: boolean; photo: boolean }>({
    described: [],
    any: false,
    photo: false,
  });

  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [showPerfect, setShowPerfect] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  // True after "Edit today's log": show the form again for a day already sent.
  const [editing, setEditing] = useState(false);
  const [planMealBudget, setPlanMealBudget] = useState<PlanMealBudget | null>(null);

  useEffect(() => {
    if (submitSuccess) notify(); // success haptic
  }, [submitSuccess]);

  // Per-field "dirty since last load" tracker. loadData() now fires silently
  // on every tab focus (not just mount), so it must not clobber a field the
  // user is actively mid-edit on. Set true in each field's onChangeText;
  // reset to false once loadData applies a fresh value cleanly (i.e. it
  // wasn't dirty at that moment) and after a successful submit, since the
  // submitted value becomes the new server-agreed baseline.
  const dirtyFieldsRef = useRef({ steps: false, weight: false, questions: false });

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setFetchError(false);

    const supabase = createMobileSupabaseClient();
    const { data: { session: sess }, error: sessError } = await supabase.auth.getSession();

    if (!sess?.user?.id) {
      console.log('[stepsDbg] loadData:no-session -> /login', { silent: !!opts?.silent });
      // An error (offline refresh) is not a logout, so keep the reminders then.
      if (!sessError) cancelDailyLogReminders();
      router.replace('/login');
      return;
    }

    const uid = sess.user.id;
    console.log('[stepsDbg] loadData:session-ok setUserId', { silent: !!opts?.silent });
    setUserId(uid);
    setSession({ access_token: sess.access_token });

    // Non-blocking, silent push token registration
    (async () => {
      try {
        if (Platform.OS !== 'ios' && Platform.OS !== 'android') return;
        const { status: existingStatus } = await Notifications.getPermissionsAsync();
        let finalStatus = existingStatus;
        if (existingStatus !== 'granted') {
          const { status } = await Notifications.requestPermissionsAsync();
          finalStatus = status;
        }
        if (finalStatus !== 'granted') return;

        const projectId =
          Constants?.expoConfig?.extra?.eas?.projectId ??
          Constants?.easConfig?.projectId;

        const tokenData = await Notifications.getExpoPushTokenAsync(
          projectId ? { projectId } : undefined
        );

        if (tokenData?.data) {
          await fetch(`${API_BASE}/api/push/register`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${sess.access_token}`,
            },
            body: JSON.stringify({
              expo_push_token: tokenData.data,
              platform: Platform.OS,
            }),
          });
        }
      } catch {
        // Silently ignore push registration failures
      }
    })();

    const todayISO = getTodayISO();
    const yesterdayISO = getYesterdayISO(todayISO);

    try {
      const [
        logsResult,
        puResult,
        subResult,
        clientResult,
        mealsResult,
        unreadResult,
        latestMsgResult,
        mealPlanResult,
      ] = await Promise.all([
        supabase
          .from('daily_logs')
          .select('client_id, coach_id, created_at, id, log_date, questions, steps, weight, weight_photo_key')
          .eq('client_id', uid)
          .order('log_date', { ascending: false })
          .limit(30),
        supabase
          .from('platform_users')
          .select('full_name, status')
          .eq('id', uid)
          .single(),
        supabase
          .from('client_subscriptions')
          .select('status')
          .eq('client_id', uid)
          .order('start_date', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('clients')
          .select('coach_id')
          .eq('id', uid)
          .single(),
        supabase
          .from('meal_entries')
          .select('id, meal_type, slot, description, photo_key')
          .eq('client_id', uid)
          .eq('log_date', todayISO),
        supabase
          .from('messages')
          .select('*', { count: 'exact', head: true })
          .eq('recipient_id', uid)
          .is('read_at', null),
        supabase
          .from('messages')
          .select('id, content, sender_id, recipient_id, created_at, read_at')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('plan_assignments')
          .select('assigned_at, plans!plan_assignments_plan_id_fkey(content)')
          .eq('client_id', uid)
          .eq('plan_type', 'meal')
          .eq('status', 'active')
          .order('assigned_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (logsResult.error || puResult.error || clientResult.error || mealsResult.error) {
        setFetchError(true);
      }

      if (typeof unreadResult.count === 'number') {
        setUnreadCount(unreadResult.count);
      }

      const mealPlan = mealPlanResult.data?.plans as { content: unknown } | null | undefined;
      setPlanMealBudget(parsePlanMealBudget(mealPlan?.content));

      const allLogs = (logsResult.data ?? []) as DailyLogRow[];
      const todayRow = allLogs.find((l) => l.log_date === todayISO) ?? null;
      const yesterdayRow = allLogs.find((l) => l.log_date === yesterdayISO) ?? null;

      setTodayLog(todayRow);
      if (!logsResult.error) setSubmittedDay(isDailyLogSubmitted(todayRow) ? todayISO : null);
      setYesterdayLog(yesterdayRow);
      if (!logsResult.error) setWeekDotsData(weekDots(allLogs, todayISO));

      const streakReq = ++streakReqRef.current;
      void fetchStreak(supabase, uid, todayISO).then((n) => {
        if (n !== null && streakReq === streakReqRef.current) setStreak(n);
      });

      if (todayRow) {
        // Skip overwriting any field the user is actively mid-edit on (see
        // dirtyFieldsRef above) — this silent load fires on every tab focus,
        // and a background refetch must never discard an unsaved keystroke.
        if (!dirtyFieldsRef.current.steps) {
          setSteps(todayRow.steps !== null ? String(todayRow.steps) : '');
        }
        if (!dirtyFieldsRef.current.weight) {
          setWeight(todayRow.weight !== null ? todayRow.weight.toFixed(1) : '');
        }
        setExistingWeightPhotoKey(todayRow.weight_photo_key ?? null);
        if (!dirtyFieldsRef.current.questions) {
          setQuestions(todayRow.questions ?? '');
        }
      }

      if (puResult.data) {
        setClientFullName(puResult.data.full_name ?? '');
        setUserStatus(puResult.data.status as UserStatus);
      }
      if (subResult.data) {
        setSubStatus(subResult.data.status as SubStatus);
      }
      if (clientResult.data?.coach_id) {
        const cId = clientResult.data.coach_id;
        setCoachId(cId);

        // Fetch coach full name
        const { data: coachData } = await supabase
          .from('platform_users')
          .select('full_name')
          .eq('id', cId)
          .single();

        if (coachData?.full_name) {
          setCoachName(coachData.full_name);
          setCoachInitials(initialsOf(coachData.full_name));
        }
      }

      if (latestMsgResult.data) {
        setLatestMessage(latestMsgResult.data as MessagePreview);
      }

      if (mealsResult.data) {
        const rows = mealsResult.data;
        const described = rows.filter((r) => (r.description ?? '').trim().length > 0);
        setMeals({
          // kcal-left counts slot 1 only (null slot = legacy 1); the second snack still marks the task.
          described: described.filter((r) => rowSlot(r) === 1).map((r) => r.meal_type as MealType),
          any: described.length > 0,
          photo: rows.some((r) => !!r.photo_key),
        });
      }
    } catch {
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const [refreshing, setRefreshing] = useState(false);

  // Reads the device's live step count and, if there's a newer reading,
  // syncs it into the Steps field + server. Runs automatically on every
  // tab focus (see useFocusEffect below), not just once per app session —
  // a one-shot mount-only version of this used to leave the KPI frozen at
  // whatever it read the very first time, for the entire app session, with
  // no way to force a fresh read. `manual` marks a user-triggered refresh
  // (drives the small refresh button's spinner and its "unavailable" hint).
  // Primary source is Health Connect (Android 14+ ships it in the OS, and its
  // aggregate() query can include on-device steps automatically). On Android
  // < 14, where HC does no native counting, we fall back to the hardware
  // TYPE_STEP_COUNTER sensor read directly in lib/stepsNativeCounter.ts (the
  // fallback attempt lives in syncSteps below, not here). The old expo-sensors
  // Pedometer tier was NOT reinstated: Pedometer.getStepCountAsync(start,end)
  // is iOS-only and always threw "Getting step count for date range is not
  // supported on Android yet" (BUG-015), so it never produced a step on
  // Android. When no source has anything usable the UI falls through to the
  // OCR/photo step entry below. Returns null when this source has
  // nothing usable, plus the source's own status string so a diagnostic
  // log can show WHY it came back empty, not just that it did.
  // Returns the read-source's own status string alongside the value —
  // not just number|null — so a diagnostic log can show WHY a tier came
  // back empty (unavailable/permission_denied/no_data/error), not just
  // that it did. Collapsing to null earlier was fine for the sync
  // decision but threw away exactly what's needed to debug a stuck KPI
  // from logcat.
  type StepsAttempt = { steps: number | null; status: string };

  const tryHealthConnectSteps = async (): Promise<StepsAttempt> => {
    const available = await isHealthConnectAvailable();
    if (!available) return { steps: null, status: 'unavailable' };
    let granted = await hasHealthConnectStepsPermission();
    if (!granted) granted = await requestHealthConnectStepsPermission();
    if (!granted) return { steps: null, status: 'permission_denied' };
    const result = await readHealthConnectSteps();
    return { steps: result.status === 'ok' ? result.steps : null, status: result.status };
  };

  const syncSteps = useCallback(
    async (manual = false) => {
      // [stepsDbg] TEMPORARY cold-start diagnostics — correlation tag `t`,
      // booleans only (never the userId). Remove after root-cause confirmed.
      const t = Date.now() % 100000;
      console.log('[stepsDbg] syncSteps:enter', {
        t,
        manual,
        hasUser: !!userId,
        inFlight: stepsSyncInFlightRef.current,
      });
      if (!userId) {
        console.log('[stepsDbg] syncSteps:skip', { t, reason: 'no-user' });
        return;
      }
      // Covers both trigger paths (tab-focus auto-sync and the manual
      // button) — without this, a manual tap while an automatic sync is
      // still in flight could run two overlapping syncs that both write
      // to the server.
      if (stepsSyncInFlightRef.current) {
        console.log('[stepsDbg] syncSteps:skip', { t, reason: 'in-flight' });
        return;
      }
      stepsSyncInFlightRef.current = true;
      if (manual) {
        setStepsSyncError(false);
      }
      try {
        const today = getTodayISO();
        const overrideActive = await isManualOverrideActiveToday(today);
        // A manual override active today means the user (or a prior OCR
        // read) already set today's value deliberately — never let an
        // automatic sync from any source overwrite that, regardless of
        // which tier would otherwise succeed.
        if (overrideActive) {
          console.log('[stepsDbg] syncSteps:skip', { t, reason: 'override' });
          if (manual) setStepsSyncUnavailable(false);
          return;
        }

        const hcAttempt = await tryHealthConnectSteps();
        let steps = hcAttempt.steps;
        let source: 'health_connect' | 'device_counter' | null =
          steps !== null ? 'health_connect' : null;

        // HC yielded nothing. If the device has a hardware step counter, read it
        // directly (lib/stepsNativeCounter.ts). On Android 14+ Health Connect
        // aggregates on-device steps ONLY when some app feeds it, so an empty HC
        // (no_data) on a phone that still has the sensor must fall back to the
        // sensor or steps never populate — the real-world "steps missing" case.
        // steps===null here means HC contributed nothing, so reading the sensor
        // cannot double-count. Gate on the sensor alone, not on HC-unsupported.
        let counterStatus: string | null = null;
        if (steps === null) {
          const support0 = getStepCollectionSupport();
          if (support0.capability?.hasStepCounterSensor) {
            const counter = await readDeviceCounterSteps(today);
            counterStatus = counter.status;
            if (counter.status === 'ok') {
              steps = counter.steps;
              source = 'device_counter';
            }
          }
        }

        // Unconditional, not __DEV__-gated — __DEV__ is false in this
        // preview/production build, so a gated log would never surface
        // in a logcat pull from a pilot device (same reasoning as
        // weightOcr.ts's failure log).
        console.log('[stepsForegroundSync]', {
          today,
          healthConnect: hcAttempt.status,
          deviceCounter: counterStatus,
          steps,
          source,
          manual,
        });

        if (steps === null) {
          // Health Connect had nothing usable. Distinguish a device that
          // CANNOT natively collect its own steps (API<34 / SDK ext<20 / no
          // step sensor — see lib/stepsCapability.ts) from a transient "no
          // data yet" on a capable device, so the fallback copy is honest.
          // No value is written here, so a no_data device never records a
          // false zero.
          const support = getStepCollectionSupport();
          const hasSensor = !!support.capability?.hasStepCounterSensor;
          // 'unsupported' means NO auto path exists — neither HC-native counting
          // NOR a hardware step sensor. A phone WITH the sensor is never
          // unsupported, even on API < 34: the TYPE_STEP_COUNTER fallback reads
          // it, so a null there is 'no_data' (or 'permission_denied' when
          // ACTIVITY_RECOGNITION was refused), not "this phone can't auto-track".
          const reason =
            hcAttempt.status === 'permission_denied' || counterStatus === 'denied'
              ? 'permission_denied'
              : !support.supported && !hasSensor
                ? 'unsupported'
                : hcAttempt.status === 'error'
                  ? 'error'
                  : 'no_data';
          setStepsReason(reason);
          console.log('[stepsForegroundSync] no-value', {
            hc: hcAttempt.status,
            counter: counterStatus,
            reason,
            cap: support.supported ? 'supported' : support.reason,
            hasSensor,
            manual,
          });
          // Surface the photo fallback whenever auto-track can't deliver now: an
          // unsupported device, a denied permission, a hard "unavailable", or a
          // sensor phone that still produced no reading (so the user isn't stuck
          // at "—" with no action). A capable HC device with a transient no_data
          // and no sensor stays gated on a manual pull to avoid nagging.
          if (
            reason === 'unsupported' ||
            reason === 'permission_denied' ||
            hcAttempt.status === 'unavailable' ||
            hasSensor ||
            manual
          ) {
            setStepsSyncUnavailable(true);
          }
          return;
        }
        setStepsReason(null);
        setStepsSyncUnavailable(false);
        setStepsSyncError(false);
        setStepsSource(source);

        // Health Connect takes precedence over an OCR-derived value for the
        // same day: overwrite any pending OCR count and clear its fallback
        // UI. OCR only runs when HC was unavailable, so this never clobbers a
        // newer HC read with OCR — only the reverse.
        dirtyFieldsRef.current.steps = false;
        setStepsOcrState(initialStepsOcrState);
        setSteps(String(steps));
        setSubmitSuccess(false);
        const supabase = createMobileSupabaseClient();
        const { error } = await updateTodayLog(supabase, { p_steps: steps }, today);
        if (error) {
          if (manual) setStepsSyncError(true);
          console.log('[stepsForegroundSync] update_today_log failed', error);
        }

        await registerStepsBackgroundTask();
      } catch (err) {
        if (manual) setStepsSyncError(true);
        console.log('[stepsForegroundSync] unexpected error', err);
        // Never let steps auto-sync crash or block the Daily Log.
      } finally {
        console.log('[stepsDbg] syncSteps:exit', { t });
        stepsSyncInFlightRef.current = false;
      }
    },
    [userId]
  );

  // Weight has NO Health Connect auto-fill, by design. The coaching
  // anti-cheat model requires a SCALE PHOTO as proof for every weight
  // reading, and a Health Connect value arrives with no photo — so it
  // would bypass the evidence requirement (and is almost always empty
  // anyway without a smart scale). Weight comes only from the photo-OCR
  // flow or, after WEIGHT_PHOTO_MAX_ATTEMPTS failed photos, manual entry
  // with the photo still attached. Steps auto-sync (Health Connect) is
  // unaffected — it has no such proof requirement.

  // Pull-to-refresh reloads server data and re-runs the Steps Health
  // Connect sync. Weight is intentionally NOT synced here (see above).
  const onRefresh = useCallback(async () => {
    console.log('[stepsDbg] onRefresh:fire');
    setRefreshing(true);
    await Promise.all([loadData({ silent: true }), syncSteps(true)]);
    setRefreshing(false);
  }, [loadData, syncSteps]);

  // [stepsDbg] TEMPORARY — home mount/unmount, to see if the tab screen is
  // preserved across tab switches (no unmount) or torn down. Remove after.
  useEffect(() => {
    console.log('[stepsDbg] home:mount');
    return () => console.log('[stepsDbg] home:unmount');
  }, []);

  useFocusEffect(
    useCallback(() => {
      console.log('[stepsDbg] focusEffect:fire');
      syncSteps();
    }, [syncSteps])
  );

  // Cold-start guarantee: on a cold launch the focus-effect above fires on
  // first focus BEFORE auth has finished loading (userId still null, so
  // syncSteps returns early at its `if (!userId) return` guard and never logs
  // a sync). Re-run it once userId is set. syncSteps's in-flight ref makes this
  // idempotent with the focus-triggered run, so no duplicate request is sent.
  useEffect(() => {
    console.log('[stepsDbg] userIdEffect:fire', { hasUser: !!userId });
    if (userId) syncSteps();
  }, [userId, syncSteps]);

  // Refetch on every tab focus (silent — no full-screen spinner), not just
  // mount. loadData's own Promise.all already covers unread-count and
  // latest-message (what this effect used to fetch by hand) *and*
  // meal_entries/daily_logs, so switching between Home and Meals never shows
  // stale data — including the kcal-left hero number, which must agree
  // between tabs. Same pattern as report.tsx's silent focus-refetch.
  useFocusEffect(
    useCallback(() => {
      loadData({ silent: true });
    }, [loadData])
  );

  // Real phone photos run several thousand px on a side; a picked asset
  // below this on either dimension is a thumbnail/screenshot crop, not a
  // usable photo — reject it before uploading it for OCR.
  const MIN_OCR_DIMENSION = 500;

  // Upload a weight photo to tenant-media and return its stored key. Pulled
  // out of handleSubmit so capture-time OCR and save both go through one path.
  // Caller guarantees coachId/userId/session are set.
  const uploadWeightPhoto = async (
    uri: string,
    kind: 'weight' | 'steps' = 'weight'
  ): Promise<string> => {
    const ext = uri.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';
    const contentType = ext === 'png' ? 'image/png' : 'image/jpeg';
    const imageBlob = await fetch(uri).then((r) => r.blob());
    const filename = `${Date.now()}_${kind}.${ext}`;
    const path = `${coachId}/${userId}/${filename}`;

    const urlRes = await fetch(`${API_BASE}/api/storage/signed-upload-url`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session!.access_token}`,
      },
      body: JSON.stringify({ path, content_type: contentType, size: imageBlob.size }),
    });
    if (!urlRes.ok) throw new Error(`signed-upload-url ${urlRes.status}`);
    const { signed_url, path: confirmedPath } = (await urlRes.json()) as {
      signed_url: string;
      path: string;
    };

    const putRes = await fetch(signed_url, {
      method: 'PUT',
      headers: { 'Content-Type': contentType },
      body: imageBlob,
    });
    if (!putRes.ok) throw new Error(`photo PUT ${putRes.status}`);
    return confirmedPath;
  };

  // Seven-segment scale displays defeat on-device ML Kit (it drops the "7"),
  // so the read now happens server-side: upload the photo, then ask the
  // platform to read it (POST /api/weight/ocr) and return the kg number. The
  // uploaded key is kept so save does not re-upload the same photo. A failed
  // read still retains the photo as proof and advances the retake ladder.
  const runWeightOcr = async (photoUri: string) => {
    // Claim this run. A later run (user retook) bumps the id, so a stale
    // result from this run is discarded instead of clobbering the field.
    const runId = ++weightOcrRunIdRef.current;
    setWeightPhotoTooSmall(false);
    setWeightOcrBusy(true);

    const failThisRun = () => {
      // Only advance the attempt ladder if still the latest run — a superseded
      // run must not unlock manual entry early.
      if (weightOcrRunIdRef.current === runId) {
        setWeightOcrState((s) => reduceWeightOcrState(s, { type: 'OCR_FAILURE', photoUri }));
      }
    };

    try {
      if (!coachId || !userId || !session) {
        failThisRun();
        return;
      }

      // 1. Upload the photo to the platform.
      let key: string;
      try {
        key = await uploadWeightPhoto(photoUri);
      } catch (err) {
        console.warn(
          '[weight-ocr] photo upload failed:',
          err instanceof Error ? err.message : err
        );
        failThisRun();
        return;
      }
      if (weightOcrRunIdRef.current !== runId) return; // superseded mid-upload
      // Retain the key so handleSubmit reuses it instead of uploading again.
      // The latest photo wins — matches the "last photo is the proof" rule.
      setUploadedWeightKey(key);

      // 2. Ask the server to read the scale number from that photo.
      let value: number | null = null;
      try {
        const res = await fetch(`${API_BASE}/api/weight/ocr`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ path: key }),
        });
        if (res.ok) {
          value = ((await res.json()) as { weightKg: number | null }).weightKg;
        } else {
          console.warn('[weight-ocr] server OCR HTTP', res.status);
        }
      } catch (err) {
        console.warn(
          '[weight-ocr] server OCR request failed:',
          err instanceof Error ? err.message : err
        );
      }

      if (weightOcrRunIdRef.current !== runId) return; // superseded while reading

      if (value !== null) {
        setWeightOcrState((s) =>
          reduceWeightOcrState(s, { type: 'OCR_SUCCESS', photoUri, value })
        );
        setWeight(String(value));
        setWeightSource('ocr');
        dirtyFieldsRef.current.weight = true;
        setSubmitSuccess(false);
      } else {
        // Photo uploaded fine but unreadable — retake (or unlock manual after
        // the budget). The uploaded photo is still retained as proof.
        failThisRun();
      }
    } finally {
      // Clear the busy spinner only if no newer run has taken over.
      if (weightOcrRunIdRef.current === runId) setWeightOcrBusy(false);
    }
  };

  const handleWeightGalleryPress = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      // Same as camera denial: never bypass the photo requirement.
      setWeightCameraDenied(true);
      return;
    }
    setWeightCameraDenied(false);

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });

    if (result.canceled || !result.assets[0]) return;
    const asset = result.assets[0];
    if (asset.width < MIN_OCR_DIMENSION || asset.height < MIN_OCR_DIMENSION) {
      setWeightPhotoTooSmall(true);
      setWeightOcrState((s) => reduceWeightOcrState(s, { type: 'OCR_FAILURE', photoUri: asset.uri }));
      return;
    }
    await runWeightOcr(asset.uri);
  };

  // Single "From photo" entry point (spec: one quiet control, no visible
  // Camera / Gallery pair). "Take Photo" opens the guided scale camera
  // (WeightCaptureCamera); "Choose from Library" is the gallery fallback.
  const handleFromPhotoPress = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Take Photo', 'Choose from Library', 'Cancel'], cancelButtonIndex: 2 },
        (index) => {
          if (index === 0) setWeightCamOpen(true);
          if (index === 1) handleWeightGalleryPress();
        }
      );
    } else {
      // Deferred, not called directly: launching the camera/gallery
      // activity synchronously from inside an Android AlertDialog's
      // onPress can race the dialog's own dismiss/window-teardown,
      // leaving a stuck translucent scrim behind on some OEM Android
      // builds. Letting the dialog fully close first (one tick) avoids
      // the race entirely.
      Alert.alert('From photo', undefined, [
        { text: 'Take Photo', onPress: () => setTimeout(() => setWeightCamOpen(true), 300) },
        { text: 'Choose from Library', onPress: () => setTimeout(handleWeightGalleryPress, 300) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };

  // OCR fallback for Steps — only ever reachable from the UI when the
  // primary Health Connect path has already failed/is unavailable (see
  // the conditional render of the "From Photo" trigger below), matching
  // the fallback-hierarchy requirement: Health Connect first, OCR only as
  // a fallback, never a parallel/competing input path.
  const runStepsOcr = async (photoUri: string) => {
    setStepsOcrBusy(true);
    try {
      if (!coachId || !userId || !session) {
        setStepsOcrState((s) => reduceStepsOcrState(s, { type: 'OCR_FAILURE', photoUri }));
        return;
      }

      // Read server-side (same Gemini route as weight, mode=steps) instead of
      // on-device ML Kit: ML Kit was unreliable on real devices and the server
      // path works regardless of sensor / Health Connect state. Upload, then
      // ask the platform to read the step count.
      let key: string;
      try {
        key = await uploadWeightPhoto(photoUri, 'steps');
      } catch (err) {
        console.warn('[steps-ocr] photo upload failed:', err instanceof Error ? err.message : err);
        setStepsOcrState((s) => reduceStepsOcrState(s, { type: 'OCR_FAILURE', photoUri }));
        return;
      }

      let value: number | null = null;
      try {
        const res = await fetch(`${API_BASE}/api/weight/ocr`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ path: key, mode: 'steps' }),
        });
        if (res.ok) {
          value = ((await res.json()) as { steps: number | null }).steps;
        } else {
          console.warn('[steps-ocr] server OCR HTTP', res.status);
        }
      } catch (err) {
        console.warn('[steps-ocr] server OCR request failed:', err instanceof Error ? err.message : err);
      }

      if (value !== null) {
        setStepsOcrState((s) =>
          reduceStepsOcrState(s, { type: 'OCR_SUCCESS_HIGH_CONFIDENCE', photoUri, value })
        );
        setSteps(String(value));
        setStepsSource('ocr');
        dirtyFieldsRef.current.steps = true;
        setSubmitSuccess(false);
      } else {
        setStepsOcrState((s) => reduceStepsOcrState(s, { type: 'OCR_FAILURE', photoUri }));
      }
    } finally {
      setStepsOcrBusy(false);
    }
  };

  const handleStepsCameraPress = async () => {
    const { status } = await ImagePicker.requestCameraPermissionsAsync();
    if (status !== 'granted') {
      setStepsOcrState((s) => reduceStepsOcrState(s, { type: 'PERMISSION_DENIED' }));
      return;
    }

    const result = await ImagePicker.launchCameraAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });

    if (result.canceled || !result.assets[0]) return;
    await runStepsOcr(result.assets[0].uri);
  };

  const handleStepsGalleryPress = async () => {
    const { status } = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (status !== 'granted') {
      setStepsOcrState((s) => reduceStepsOcrState(s, { type: 'PERMISSION_DENIED' }));
      return;
    }

    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ImagePicker.MediaTypeOptions.Images,
      quality: 0.7,
    });

    if (result.canceled || !result.assets[0]) return;
    await runStepsOcr(result.assets[0].uri);
  };

  const handleStepsFromPhotoPress = () => {
    if (Platform.OS === 'ios') {
      ActionSheetIOS.showActionSheetWithOptions(
        { options: ['Take Photo', 'Choose from Library', 'Cancel'], cancelButtonIndex: 2 },
        (index) => {
          if (index === 0) handleStepsCameraPress();
          if (index === 1) handleStepsGalleryPress();
        }
      );
    } else {
      // Same deferred-launch reasoning as handleFromPhotoPress above.
      Alert.alert('Steps from photo', undefined, [
        { text: 'Take Photo', onPress: () => setTimeout(handleStepsCameraPress, 300) },
        { text: 'Choose from Library', onPress: () => setTimeout(handleStepsGalleryPress, 300) },
        { text: 'Cancel', style: 'cancel' },
      ]);
    }
  };

  const failSubmit = (message: string) => {
    setSubmitError(message);
    notify(Haptics.NotificationFeedbackType.Error);
  };

  const handleSubmit = async () => {
    // Duplicate-submit guard: a double-tap (or a tap while the previous
    // submit's async upload/RPC is still running) must not fire twice.
    if (submitting) return;
    setSubmitError(null);
    setSubmitSuccess(false);

    let parsedSteps: number | null = null;
    let parsedWeight: number | null = null;

    // Evidence policy: a weight value may only be logged with a scale
    // photo — one captured this session (retained for upload) or already
    // stored on today's log. Enforced here AND in the RPC (migration 025).
    const hasWeightPhotoEvidence =
      !!weightOcrState.retainedPhotoUri || !!existingWeightPhotoKey;
    const weightErr = weightSubmitError(weight, hasWeightPhotoEvidence);
    if (weightErr) {
      failSubmit(weightErr);
      return;
    }

    if (steps.trim()) {
      if (steps.includes('.')) {
        failSubmit('Steps must be a whole number.');
        return;
      }
      const n = parseInt(steps, 10);
      if (isNaN(n)) {
        failSubmit('Steps must be a whole number.');
        return;
      }
      if (n < 0 || n > 99999) {
        failSubmit('Steps must be between 0 and 99999.');
        return;
      }
      parsedSteps = n;
    }

    if (weight.trim()) {
      const w = parseFloat(weight);
      if (isNaN(w)) {
        failSubmit('Enter a valid weight.');
        return;
      }
      if (w < 0 || w > 999.9) {
        failSubmit('Weight must be between 0 and 999.9 kg.');
        return;
      }
      parsedWeight = w;
    }

    if (questions.length > 2000) {
      failSubmit('Questions field is too long (max 2000 characters).');
      return;
    }

    setSubmitting(true);

    try {
      // runWeightOcr already uploaded the photo at capture to read it; reuse
      // that key so the same photo is not uploaded twice. Only fall back to
      // uploading here if there is a retained photo with no key yet (e.g. the
      // capture-time upload failed but left a photo to retry).
      let finalWeightPhotoKey: string | null = uploadedWeightKey;
      if (!finalWeightPhotoKey && weightOcrState.retainedPhotoUri) {
        if (!coachId || !userId || !session) {
          failSubmit('Weight photo upload failed. Try again.');
          setSubmitting(false);
          return;
        }

        const wExt = weightOcrState.retainedPhotoUri.toLowerCase().endsWith('.png')
          ? 'png'
          : 'jpeg';
        const wContentType = wExt === 'png' ? 'image/png' : 'image/jpeg';

        const wImageBlob = await fetch(weightOcrState.retainedPhotoUri).then((r) => r.blob());
        const wSize = wImageBlob.size;

        const wFilename = `${Date.now()}_weight.${wExt}`;
        const wPath = `${coachId}/${userId}/${wFilename}`;

        const wUrlRes = await fetch(`${API_BASE}/api/storage/signed-upload-url`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ path: wPath, content_type: wContentType, size: wSize }),
        });

        if (!wUrlRes.ok) {
          failSubmit('Weight photo upload failed. Try again.');
          setSubmitting(false);
          return;
        }

        const { signed_url: wSignedUrl, path: wConfirmedPath } = (await wUrlRes.json()) as {
          signed_url: string;
          path: string;
        };

        const wPutRes = await fetch(wSignedUrl, {
          method: 'PUT',
          headers: { 'Content-Type': wContentType },
          body: wImageBlob,
        });

        if (!wPutRes.ok) {
          failSubmit('Weight photo upload failed. Try again.');
          setSubmitting(false);
          return;
        }

        finalWeightPhotoKey = wConfirmedPath;
      }

      const supabase = createMobileSupabaseClient();
      const todayISO = getTodayISO();

      const args: TodayLogArgs = {};
      // Steps is system-managed: only write it from a submit when the value
      // was freshly collected THIS session by OCR (dirtyFieldsRef.steps set
      // in runStepsOcr). A Health Connect count writes itself directly in
      // syncSteps; a value merely loaded from the server (dirty=false) is
      // stale and must never be re-sent.
      if (parsedSteps !== null && dirtyFieldsRef.current.steps) args.p_steps = parsedSteps;
      if (parsedWeight !== null) args.p_weight = parsedWeight;
      if (questions.trim()) args.p_questions = questions.trim();
      if (finalWeightPhotoKey !== null) args.p_weight_photo_key = finalWeightPhotoKey;

      const { error: rpcError } = await updateTodayLog(supabase, args, todayISO);
      if (!rpcError) {
        if (args.p_weight !== undefined || args.p_questions) setSubmittedDay(todayISO);
        // Submitted values become the new server-agreed baseline — clear
        // dirty flags so the next silent loadData() can sync these fields
        // again (e.g. if edited from another device).
        dirtyFieldsRef.current.steps = false;
        dirtyFieldsRef.current.weight = false;
        dirtyFieldsRef.current.questions = false;
        // The weight photo key now stored on the server row: the one
        // uploaded this submit, or the one already there (COALESCE keeps
        // it when p_weight_photo_key is omitted). Tracked so a later edit
        // of the same day still counts as having evidence.
        const storedWeightPhotoKey = finalWeightPhotoKey ?? existingWeightPhotoKey;
        setTodayLog((prev) => ({
          ...(prev ?? {
            client_id: userId ?? '',
            coach_id: coachId ?? '',
            created_at: new Date().toISOString(),
            id: '',
            log_date: todayISO,
            questions: null,
            steps: null,
            weight: null,
            weight_photo_key: null,
          }),
          weight: parsedWeight,
          steps: parsedSteps,
          questions: questions.trim() || null,
          weight_photo_key: storedWeightPhotoKey,
        }));
        setExistingWeightPhotoKey(storedWeightPhotoKey);
        if (finalWeightPhotoKey !== null) {
          setWeightOcrState((s) => reduceWeightOcrState(s, { type: 'RESET' }));
          setUploadedWeightKey(null);
        }

        setSubmitSuccess(true);
        setEditing(false);
        // Refresh in the background; a full reload would flash the skeleton.
        loadData({ silent: true });
      } else {
        failSubmit('Could not save your log. Check your connection and try again.');
      }
    } catch {
      failSubmit(
        'Could not save your log. Check your connection and try again.'
      );
    } finally {
      setSubmitting(false);
    }
  };

  // ── Today's three tasks ──
  const weightDone =
    (todayLog?.weight ?? null) !== null || (weight.trim().length > 0 && submitSuccess);
  const stepsDone =
    (todayLog?.steps ?? null) !== null || (steps.trim().length > 0 && submitSuccess);
  const mealsDone = meals.any || meals.photo;
  const kcalLeft = computeKcalLeft(meals.described, mealCap(planMealBudget), mealKcalMap(planMealBudget));
  const doneCount = [weightDone, mealsDone, stepsDone].filter(Boolean).length;

  const requiredAllDone = doneCount === 3;
  const perfectShownRef = useRef<string | null>(null);
  useEffect(() => {
    // Bonus screen once per day, only right after a successful submit with all three tasks done.
    const day = getTodayISO();
    if (submitSuccess && requiredAllDone && submittedDay === day && perfectShownRef.current !== day && userId) {
      perfectShownRef.current = day;
      // Show the number only after the post-submit streak lands, so it never flips from the old value.
      const req = ++streakReqRef.current;
      void fetchStreak(createMobileSupabaseClient(), userId, day)
        .then((n) => {
          if (n !== null && req === streakReqRef.current) setStreak(n);
        })
        .finally(() => setShowPerfect(true));
    }
  }, [submitSuccess, requiredAllDone, submittedDay, userId]);

  // Submit pulse: number full, log not sent yet. Reduce Motion: orange only.
  const readyToSend =
    requiredAllDone &&
    !submitSuccess &&
    submittedDay !== getTodayISO() &&
    !isSubmitBlocked(userStatus, subStatus) &&
    !submitting;
  const pulse = useSharedValue(1);
  useEffect(() => {
    if (readyToSend && !T.reduceMotion) {
      pulse.value = withRepeat(
        withSequence(
          withTiming(1.035, { duration: 700, easing: Easing.inOut(Easing.quad) }),
          withTiming(1, { duration: 700, easing: Easing.inOut(Easing.quad) })
        ),
        -1
      );
    } else {
      cancelAnimation(pulse);
      pulse.value = 1;
    }
  }, [readyToSend, T.reduceMotion, pulse]);
  const pulseStyle = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  const blocked = isSubmitBlocked(userStatus, subStatus);
  const block = blockedMessage(userStatus, subStatus);
  // The server row decides "sent": a steps-only save does not count as a log.
  const sent = !blocked && !editing && submittedDay === getTodayISO();
  // A successful read leaves the photo with status idle: typing stays open to correct it.
  const weightTypingUnlocked =
    weightOcrState.status === 'manual_fallback' ||
    (weightOcrState.status === 'idle' && weightOcrState.retainedPhotoUri !== null);

  const firstName = clientFullName ? clientFullName.trim().split(' ')[0] : 'there';
  const statusWord = getStatusWord(userStatus, subStatus);
  const title = sent ? `${firstName}, day ${streak} sent` : statusWord ? `${firstName}, ${statusWord}` : firstName;
  const today = new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long' });
  const left = 3 - doneCount;
  const caption = blocked
    ? block?.title ?? 'Logging is off'
    : sent
      ? 'Sent. See you tomorrow'
      : submittedDay === getTodayISO()
        ? `Editing day ${streak}`
        : left > 0
          ? `${left} left for day ${streak + 1}`
          : `Submit today's log to make it day ${streak + 1}`;
  const chatText =
    latestMessage && latestMessage.sender_id !== userId ? latestMessage.content : coachName;

  const currentWeight = todayLog?.weight ?? (weight.trim() ? parseFloat(weight) : null);
  const currentSteps = steps.trim() ? parseInt(steps, 10) : todayLog?.steps ?? null;
  const weightFailed = weightOcrState.status !== 'idle';
  const stepsFailed = !blocked && !sent && (stepsSyncUnavailable || stepsSyncError);

  const pressWeight = () => {
    if (sent) setEditing(true);
    setSubmitSuccess(false);
    handleFromPhotoPress();
  };

  const tiles = [
    {
      id: 'weight',
      label: 'Weigh in',
      value: weightOcrBusy
        ? 'Reading…'
        : currentWeight !== null && Number.isFinite(currentWeight)
          ? `${currentWeight.toFixed(1)} kg`
          : weightFailed
            ? 'Retake photo'
            : 'Scale photo',
      sub: blocked
        ? 'Locked'
        : weightFailed
          ? 'Photo saved as proof'
          : yesterdayLog?.weight != null
            ? `Yesterday ${yesterdayLog.weight.toFixed(1)} kg`
            : 'A photo of your scale is required',
      done: weightDone,
      warn: !blocked && !sent && weightFailed,
      locked: blocked,
      busy: weightOcrBusy,
      onPress: pressWeight,
    },
    {
      id: 'meals',
      label: 'Meals',
      value: kcalLeft.toLocaleString(),
      sub: 'kcal left',
      done: mealsDone,
      onPress: () => router.navigate('/(client)/meals'),
    },
    {
      id: 'steps',
      label: 'Steps',
      value: currentSteps !== null ? currentSteps.toLocaleString() : '--',
      sub: currentSteps === null
        ? 'not counted yet'
        : stepsSource === 'ocr'
          ? 'read from your photo'
          : stepsSource === 'device_counter'
            ? 'approx., since you opened the app'
            : 'counted by your phone',
      done: stepsDone,
      warn: stepsFailed && currentSteps === null,
      busy: stepsOcrBusy,
      onPress: () => (stepsFailed ? handleStepsFromPhotoPress() : syncSteps(true)),
    },
  ];

  return (
    <View style={styles.screen}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : 'height'} style={{ flex: 1 }}>
        <ScrollView
          contentContainerStyle={{ flexGrow: 1 }}
          keyboardShouldPersistTaps="handled"
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.onHero} />
          }
        >
          <StreakHero
            date={today}
            title={title}
            streak={streak}
            fill={blocked ? 0 : sent ? 1 : doneCount / 3}
            caption={caption}
            week={weekDotsData}
            chatText={chatText}
            coachInitials={coachInitials}
            unreadCount={unreadCount}
            onOpenChat={() => router.push('/messages')}
          />
          <PerfectDay visible={showPerfect} streak={streak} onClose={() => setShowPerfect(false)} />

          <View style={styles.sheetBack}>
            <View style={styles.sheet}>
              {fetchError && <BlockedBanner red body="Could not load your data. Pull to retry." />}

              {loading ? (
                <SkeletonGroup cards={3} cardHeight={90} />
              ) : (
                <>
                  {blocked && block && (
                    <BlockedBanner
                      red
                      body={block.body}
                      action="Message coach"
                      onAction={() => router.push('/messages')}
                    />
                  )}
                  {sent && (
                    <View style={styles.sentRow}>
                      <View style={styles.sentTick}>
                        <Text style={styles.sentTickText}>✓</Text>
                      </View>
                      <Text style={styles.sentText}>Today's log is with {coachName}</Text>
                    </View>
                  )}
                  {!blocked && !sent && weightOcrState.status === 'retry' && (
                    <BlockedBanner
                      body={`${
                        weightPhotoTooSmall
                          ? "That photo's too small to read. Get closer to the display."
                          : "Couldn't read the weight from that photo."
                      } Attempt ${weightOcrState.attempt} of ${WEIGHT_PHOTO_MAX_ATTEMPTS}.`}
                      action="Retake"
                      onAction={pressWeight}
                    />
                  )}
                  {!blocked && !sent && weightOcrState.status === 'manual_fallback' && (
                    <BlockedBanner
                      body={`Couldn't read the scale after ${WEIGHT_PHOTO_MAX_ATTEMPTS} photos. Type your weight. Your photo is still saved as proof.`}
                      action="Retake"
                      onAction={pressWeight}
                    />
                  )}
                  {/* Denied access is a recovery path, not a bypass: typing stays locked. */}
                  {!blocked && weightCameraDenied && weightOcrState.status !== 'manual_fallback' && (
                    <BlockedBanner
                      body="Camera access is off. A scale photo is required."
                      action="Open Settings"
                      onAction={() => Linking.openSettings()}
                    />
                  )}
                  {stepsFailed && currentSteps === null && (
                    <BlockedBanner
                      body={
                        stepsSyncError
                          ? "Couldn't get steps from your phone. Pull down to try again."
                          : stepsReason === 'unsupported'
                            ? "This phone can't track steps. Add a photo of your step count."
                            : stepsReason === 'permission_denied'
                              ? "Your phone isn't sharing steps. Allow access to count them automatically."
                              : stepsReason === 'no_data'
                                ? 'No step source yet. Link Google Fit or Samsung Health in Health Connect.'
                                : "Couldn't get steps from your phone. Add a photo of your step count."
                      }
                    />
                  )}
                  {!blocked && !sent && stepsOcrState.status !== 'idle' && currentSteps === null && (
                    <BlockedBanner
                      body="Couldn't read a step count from that photo."
                      action="Retake"
                      onAction={handleStepsFromPhotoPress}
                    />
                  )}

                  <TaskTiles tiles={tiles} />

                  {stepsSource === 'device_counter' && !sent && (
                    <Text style={styles.hint}>
                      Steps are approximate. For your full day, link a step app to Health Connect.
                    </Text>
                  )}

                  {stepsFailed && currentSteps === null && (
                    <View style={styles.pairRow}>
                      {stepsReason === 'permission_denied' && (
                        <TouchableOpacity
                          style={[styles.pairBtn, styles.pairBtnDark]}
                          onPress={() => syncSteps(true)}
                          accessibilityRole="button"
                        >
                          <Text style={[styles.pairText, { color: '#fff' }]}>Allow step access</Text>
                        </TouchableOpacity>
                      )}
                      <TouchableOpacity
                        style={styles.pairBtn}
                        onPress={handleStepsFromPhotoPress}
                        disabled={stepsOcrBusy}
                        accessibilityRole="button"
                      >
                        {stepsOcrBusy ? (
                          <ActivityIndicator color={T.accent} />
                        ) : (
                          <Text style={styles.pairText}>Photo of steps</Text>
                        )}
                      </TouchableOpacity>
                    </View>
                  )}

                  {!blocked && !sent && weightTypingUnlocked && (
                    <View style={styles.weightField}>
                      <Text style={styles.weightLabel}>
                        {weightOcrState.status === 'manual_fallback' ? 'Type your weight (kg)' : 'Read from photo. Fix if wrong (kg)'}
                      </Text>
                      <TextInput
                        style={styles.weightInput}
                        value={weight}
                        onChangeText={(v) => {
                          setWeight(v);
                          dirtyFieldsRef.current.weight = true;
                          setSubmitSuccess(false);
                        }}
                        placeholder="72.5"
                        placeholderTextColor={T.inkSub}
                        keyboardType="decimal-pad"
                        accessibilityLabel="Weight in kilograms"
                      />
                    </View>
                  )}

                  {!blocked && !sent && (
                    <TextInput
                      style={styles.ask}
                      value={questions}
                      onChangeText={(v) => {
                        setQuestions(v);
                        dirtyFieldsRef.current.questions = true;
                        setSubmitSuccess(false);
                      }}
                      placeholder="Question for your coach"
                      placeholderTextColor={T.inkSub}
                      multiline
                      maxLength={2000}
                    />
                  )}

                  {submitError !== null && (
                    <Reanimated.Text entering={FadeIn.duration(180)} style={styles.error}>
                      {submitError}
                    </Reanimated.Text>
                  )}
                  {submitSuccess && !sent && submittedDay !== getTodayISO() && (
                    <Text style={styles.hint}>Saved. Add your weight or a question to count today.</Text>
                  )}

                  <Reanimated.View style={pulseStyle}>
                    <TouchableOpacity
                      style={[
                        styles.send,
                        readyToSend && styles.sendReady,
                        (blocked || sent) && styles.sendQuiet,
                      ]}
                      onPress={
                        sent
                          ? () => {
                              setEditing(true);
                              setSubmitSuccess(false);
                            }
                          : handleSubmit
                      }
                      disabled={submitting || blocked}
                      accessibilityRole="button"
                      accessibilityState={{ disabled: submitting || blocked, busy: submitting }}
                    >
                      {submitting ? (
                        <ActivityIndicator color={T.onAccent} />
                      ) : (
                        <Text
                          style={[
                            styles.sendText,
                            readyToSend && styles.sendTextReady,
                            sent && { color: T.ink },
                            blocked && { color: T.inkSub },
                          ]}
                        >
                          {sent ? "Edit today's log" : "Submit today's log"}
                        </Text>
                      )}
                    </TouchableOpacity>
                  </Reanimated.View>
                </>
              )}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>

      <WeightCaptureCamera
        visible={weightCamOpen}
        onClose={() => setWeightCamOpen(false)}
        onCapture={(uri, w, h) => {
          setWeightCamOpen(false);
          if (w && h && (w < MIN_OCR_DIMENSION || h < MIN_OCR_DIMENSION)) {
            setWeightPhotoTooSmall(true);
            setWeightOcrState((s) => reduceWeightOcrState(s, { type: 'OCR_FAILURE', photoUri: uri }));
            return;
          }
          runWeightOcr(uri);
        }}
      />
    </View>
  );
}

const makeStyles = (T: Theme) =>
  StyleSheet.create({
    screen: { flex: 1, backgroundColor: T.sheet },
    sheetBack: { flexGrow: 1, backgroundColor: T.hero },
    sheet: {
      flexGrow: 1,
      backgroundColor: T.sheet,
      borderTopLeftRadius: 34,
      borderTopRightRadius: 34,
      padding: 14,
      paddingBottom: TAB_BAR_CLEARANCE,
      gap: 10,
    },
    sentRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    sentTick: { width: 22, height: 22, borderRadius: 11, backgroundColor: T.gold, alignItems: 'center', justifyContent: 'center' },
    sentTickText: { color: T.onGold, fontSize: 13, fontFamily: fontFamily.headingExtraBold },
    sentText: { color: T.ink, fontSize: 13, fontFamily: fontFamily.headingExtraBold },
    hint: { color: T.inkSub, fontSize: 12, fontFamily: fontFamily.bodyMedium, paddingHorizontal: 6 },
    pairRow: { flexDirection: 'row', gap: 8 },
    pairBtn: { flex: 1, minHeight: 44, borderRadius: 99, backgroundColor: T.tile, alignItems: 'center', justifyContent: 'center' },
    pairBtnDark: { backgroundColor: T.scheme === 'dark' ? '#05071a' : '#111634' },
    pairText: { color: T.ink, fontSize: 13, fontFamily: fontFamily.headingExtraBold },
    weightField: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: 10,
      backgroundColor: T.tileLow,
      borderRadius: 18,
      paddingHorizontal: 14,
    },
    weightLabel: { flex: 1, color: T.inkSub, fontSize: 12, fontFamily: fontFamily.bodyBold },
    weightInput: { minWidth: 90, textAlign: 'right', color: T.ink, fontSize: 26, fontFamily: fontFamily.headingExtraBold, paddingVertical: 8 },
    ask: {
      minHeight: 48,
      maxHeight: 120,
      backgroundColor: T.tileLow,
      borderRadius: 20,
      paddingHorizontal: 16,
      paddingVertical: 12,
      color: T.ink,
      fontSize: 14,
      fontFamily: fontFamily.bodyMedium,
    },
    error: { color: T.danger, fontSize: 13, fontFamily: fontFamily.bodyBold, textAlign: 'center' },
    send: { minHeight: 52, borderRadius: 99, backgroundColor: T.accent, alignItems: 'center', justifyContent: 'center' },
    sendReady: { backgroundColor: T.orange },
    sendQuiet: { backgroundColor: T.tile },
    sendText: { color: T.onAccent, fontSize: 16, fontFamily: fontFamily.headingExtraBold },
    sendTextReady: { color: '#111634' },
  });
