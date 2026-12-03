import { useState, useCallback, useEffect, useRef, useMemo } from 'react';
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
  Image,
  Animated,
  Modal,
  Linking,
} from 'react-native';
import { pickPhoto } from '../../lib/pickPhoto';
import { getTodayISO } from '../../lib/stats';
import MealCamera from '../../components/MealCamera';
import DayMenuBar from '../../components/DayMenuBar';
import MenuLines from '../../components/MenuLines';
import { DayMenu, parseDayMenus, slotsInMenuOrder } from '../../lib/dayMenus';
import { useDayMenu } from '../../lib/useDayMenu';
import { useDayFileUrl } from '../../lib/useDayFileUrl';
import { Check, Image as ImageIcon, Pencil } from 'lucide-react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { LinearGradient } from 'expo-linear-gradient';
import { createMobileSupabaseClient } from '@coaching/supabase/mobile';
import {
  Theme,
  useTheme,
  fontFamily,
  Card,
  Btn,
  FieldLabel,
  SectionLabel,
  inputStyleFor,
  TAB_BAR_CLEARANCE,
} from '../../lib/design-system';
import { SkeletonGroup, Pulse } from '../../components/Skeleton';
import FadeInImage from '../../components/FadeInImage';
import { notify } from '../../lib/haptics';
import CompletionRing from '../../components/CompletionRing';
import { DEFAULT_PLAN_SLOTS, PlanSlot, completionCount, parsePlanSlots, rowSlot, slotKey } from '../../lib/mealSlots';
import { useMealReminders } from '../../lib/useMealReminders';
import {
  MealType,
  PlanMealBudget,
  computeKcalLeft,
  parsePlanMealBudget,
  mealKcalMap,
  mealCap,
} from '../../lib/mealBudget';

const API_BASE = process.env.EXPO_PUBLIC_API_BASE_URL ?? '';

type MealCardState = {
  description: string;
  // Server-confirmed description, set only on initial load (from the
  // meal_entries row) and after a successful save — never on keystrokes.
  // loggedMealTypes below is derived from this, not `description`, so a
  // sitting's slice only fills (and kcal-left only drops) once the save
  // actually persists, not while the user is mid-edit.
  savedDescription: string;
  photoUri: string | null;
  photoKey: string | null;
  existingPhotoKey: string | null;
  saving: boolean;
  error: string | null;
  success: boolean;
  // True once the user has edited `description` since the last successful
  // load/save for this card. loadData() fires silently on every tab focus
  // (not just mount), so while dirty it must skip overwriting `description`
  // from the server — otherwise a background refetch can silently discard
  // an unsaved keystroke. Cleared on a successful save for this card, since
  // the saved value becomes the new server-agreed baseline.
  dirty: boolean;
};

// Plan slots (from the active plan's content.mealSlots, else the default). Cards are keyed by
// slotKey(meal_type, slot), never meal_type alone, so the snacks stay distinct.
const emptyCard = (): MealCardState => ({
  description: '',
  savedDescription: '',
  photoUri: null,
  photoKey: null,
  existingPhotoKey: null,
  saving: false,
  error: null,
  success: false,
  dirty: false,
});

type PlanFile = { planId: string; contentType: string | null; filename: string | null };

export default function MealsScreen() {
  const T = useTheme();
  const styles = useMemo(() => makeStyles(T), [T]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [userId, setUserId] = useState<string | null>(null);
  const [coachId, setCoachId] = useState<string | null>(null);
  const [planMealBudget, setPlanMealBudget] = useState<PlanMealBudget | null>(null);
  const [slots, setSlots] = useState<PlanSlot[]>(DEFAULT_PLAN_SLOTS);
  const [session, setSession] = useState<{ access_token: string } | null>(null);

  const [cards, setCards] = useState<Record<string, MealCardState>>(() =>
    Object.fromEntries(DEFAULT_PLAN_SLOTS.map((x) => [x.key, emptyCard()]))
  );
  const [dayMenus, setDayMenus] = useState<DayMenu[]>([]);
  const menu = useDayMenu(dayMenus);
  const [mealPlanId, setMealPlanId] = useState<string | null>(null);
  const [planFile, setPlanFile] = useState<PlanFile | null>(null);
  const [planUrl, setPlanUrl] = useState<string | null>(null);
  const [planError, setPlanError] = useState<string | null>(null);
  const [planFull, setPlanFull] = useState(false);

  const [focusedField, setFocusedField] = useState<string | null>(null);

  const successAnimRefs = useRef<Record<string, Animated.Value>>({});
  const animFor = (k: string) => (successAnimRefs.current[k] ??= new Animated.Value(0));

  const playSuccessAnim = (type: string) => {
    notify(); // success haptic paired with the "Saved" confirmation
    const anim = animFor(type);
    anim.setValue(0);
    Animated.sequence([
      Animated.timing(anim, { toValue: 1, duration: 200, useNativeDriver: true }),
      Animated.delay(1400),
      Animated.timing(anim, { toValue: 0, duration: 350, useNativeDriver: true }),
    ]).start();
  };

  const todayISO = getTodayISO();

  const loadData = useCallback(async (opts?: { silent?: boolean }) => {
    if (!opts?.silent) setLoading(true);
    setFetchError(false);

    const supabase = createMobileSupabaseClient();
    const {
      data: { session: sess },
    } = await supabase.auth.getSession();

    if (!sess?.user?.id) {
      router.replace('/login');
      return;
    }

    const uid = sess.user.id;
    setUserId(uid);
    setSession({ access_token: sess.access_token });

    try {
      const [mealsResult, clientResult, mealPlanResult] = await Promise.all([
        supabase
          .from('meal_entries')
          .select('id, meal_type, slot, description, photo_key')
          .eq('client_id', uid)
          .eq('log_date', todayISO),
        supabase
          .from('clients')
          .select('coach_id')
          .eq('id', uid)
          .single(),
        supabase
          .from('plan_assignments')
          .select('assigned_at, plan_id, plans!plan_assignments_plan_id_fkey(content)')
          .eq('client_id', uid)
          .eq('plan_type', 'meal')
          .eq('status', 'active')
          .order('assigned_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);

      if (mealsResult.error || clientResult.error) {
        setFetchError(true);
      }

      if (clientResult.data) {
        setCoachId(clientResult.data.coach_id);
      }

      const mealPlan = mealPlanResult.data?.plans as { content: unknown } | null | undefined;
      setPlanMealBudget(parsePlanMealBudget(mealPlan?.content));
      const activeSlots = parsePlanSlots(mealPlan?.content) ?? DEFAULT_PLAN_SLOTS;
      setSlots(activeSlots);
      setDayMenus(parseDayMenus(mealPlan?.content));
      setCards((prev) => {
        const next = { ...prev };
        for (const x of activeSlots) next[x.key] ??= emptyCard();
        return next;
      });

      // Coach's plan file: same signed-URL flow as report.tsx handleOpenPlan.
      const file = (mealPlan?.content as { file?: { path?: string; content_type?: string; filename?: string } } | null | undefined)?.file;
      const planId = mealPlanResult.data?.plan_id as string | undefined;
      setMealPlanId(planId ?? null);
      if (planId && file?.path) {
        setPlanFile({ planId, contentType: file.content_type ?? null, filename: file.filename ?? null });
        try {
          const res = await fetch(`${API_BASE}/api/plans/download-url`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${sess.access_token}`,
            },
            body: JSON.stringify({ plan_id: planId }),
          });
          const body = res.ok ? ((await res.json()) as { signed_url?: string }) : null;
          setPlanUrl(body?.signed_url ?? null);
          setPlanError(body?.signed_url ? null : 'Could not load your plan. Pull to retry.');
        } catch {
          setPlanUrl(null);
          setPlanError('Could not load your plan. Pull to retry.');
        }
      } else {
        setPlanFile(null);
        setPlanUrl(null);
        setPlanError(null);
      }

      if (mealsResult.data) {
        setCards((prev) => {
          const updated = { ...prev };
          for (const row of mealsResult.data) {
            // Slot-aware: key by (meal_type, slot); null slot = legacy slot 1.
            const mType = slotKey(row.meal_type, rowSlot(row));
            if (updated[mType]) {
              const isDirty = updated[mType].dirty;
              updated[mType] = {
                ...updated[mType],
                // Skip overwriting the live-edited description while the
                // user is mid-edit on this card (see MealCardState.dirty
                // above) — savedDescription still tracks the true
                // server value regardless, so kcal-left stays correct.
                description: isDirty
                  ? updated[mType].description
                  : row.description ?? '',
                savedDescription: row.description ?? '',
                existingPhotoKey: row.photo_key ?? null,
                photoKey: row.photo_key ?? null,
              };
            }
          }
          return updated;
        });
      }
    } catch {
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, [todayISO]);

  // Reminders follow server-confirmed logged slots; wait for first load.
  useMealReminders(
    slots,
    loading || fetchError ? null : slots.filter((x) => !!cards[x.key]?.existingPhotoKey).map((x) => x.key)
  );

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData({ silent: true });
    setRefreshing(false);
  }, [loadData]);

  // Refetch on every tab focus (silent — no full-screen spinner), not just
  // mount, so switching between Home and Meals never shows stale
  // meal_entries data or a kcal-left number that disagrees between tabs.
  useFocusEffect(
    useCallback(() => {
      loadData({ silent: true });
    }, [loadData])
  );

  const handlePickPhoto = async (type: string) => {
    const uri = await pickPhoto('Meal photo');

    if (uri) {
      setCards((prev) => ({
        ...prev,
        [type]: {
          ...prev[type],
          photoUri: uri,
          photoKey: null,
          success: false,
          error: null,
        },
      }));
      await handleSaveMeal(type, uri);
    }
  };

  // Which slot the in-app camera is shooting; null when closed.
  const [shooting, setShooting] = useState<string | null>(null);
  const snapMeal = (type: string) => {
    if (!cards[type]?.saving) setShooting(type);
  };
  /** One tap on the shutter saves. A failed save keeps the photo for retry. */
  const onShot = async (uri: string) => {
    const type = shooting;
    setShooting(null);
    if (!type) return;
    setCards((prev) => ({ ...prev, [type]: { ...prev[type], photoUri: uri, photoKey: null, success: false, error: null } }));
    await handleSaveMeal(type, uri);
  };

  const handleSaveMeal = async (type: string, shot?: string) => {
    const card = shot ? { ...cards[type], photoUri: shot, photoKey: null } : cards[type];
    const def = slots.find((x) => x.key === type);
    if (!userId || !coachId || !session || !def) return;

    if (card.description.length > 1000) {
      setCards((prev) => ({
        ...prev,
        [type]: {
          ...prev[type],
          error: 'Description is too long (max 1000 characters).',
          success: false,
        },
      }));
      return;
    }

    setCards((prev) => ({
      ...prev,
      [type]: { ...prev[type], saving: true, error: null, success: false },
    }));

    let finalPhotoKey: string | null = card.photoKey ?? card.existingPhotoKey;

    try {
      if (card.photoUri && !card.photoKey) {
        const ext = card.photoUri.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';
        const contentType = ext === 'png' ? 'image/png' : 'image/jpeg';

        const imageBlob = await fetch(card.photoUri).then((r) => r.blob());
        const size = imageBlob.size;
        const filename = `${Date.now()}_${type.replace(':', '_')}.${ext}`;
        const path = `${coachId}/${userId}/${filename}`;

        const urlRes = await fetch(`${API_BASE}/api/storage/signed-upload-url`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ path, content_type: contentType, size }),
        });

        if (!urlRes.ok) {
          setCards((prev) => ({
            ...prev,
            [type]: {
              ...prev[type],
              saving: false,
              error: 'Photo upload failed. Try again.',
            },
          }));
          return;
        }

        const { signed_url, path: confirmedPath } = (await urlRes.json()) as {
          signed_url: string;
          path: string;
        };

        const putRes = await fetch(signed_url, {
          method: 'PUT',
          headers: { 'Content-Type': contentType },
          body: imageBlob,
        });

        if (!putRes.ok) {
          setCards((prev) => ({
            ...prev,
            [type]: {
              ...prev[type],
              saving: false,
              error: 'Photo upload failed. Try again.',
            },
          }));
          return;
        }

        finalPhotoKey = confirmedPath;
      }

      const supabase = createMobileSupabaseClient();
      const { error: upsertError } = await supabase
        .from('meal_entries')
        .upsert(
          {
            client_id: userId,
            coach_id: coachId,
            log_date: todayISO,
            meal_type: def.meal_type,
            slot: def.slot,
            description: card.description.trim() || null,
            photo_key: finalPhotoKey,
          },
          { onConflict: 'client_id,log_date,meal_type,slot' }
        );

      if (upsertError) {
        setCards((prev) => ({
          ...prev,
          [type]: {
            ...prev[type],
            saving: false,
            error: 'Could not save meal. Try again.',
          },
        }));
        return;
      }

      setCards((prev) => ({
        ...prev,
        [type]: {
          ...prev[type],
          saving: false,
          photoKey: finalPhotoKey,
          existingPhotoKey: finalPhotoKey,
          photoUri: null,
          success: true,
          error: null,
          savedDescription: card.description.trim(),
          // Saved value is now the server-agreed baseline — future silent
          // loadData() calls may sync this card's description again.
          dirty: false,
        },
      }));
      playSuccessAnim(type);
    } catch {
      setCards((prev) => ({
        ...prev,
        [type]: {
          ...prev[type],
          saving: false,
          error: 'Could not save meal. Check connection and try again.',
        },
      }));
    }
  };

  // Opened from Home or a meal reminder with ?snap=<slot|next>: go straight to the camera.
  const { snap, at } = useLocalSearchParams<{ snap?: string; at?: string }>();
  const handledSnap = useRef<string | undefined>(undefined);
  useEffect(() => {
    if (!snap || loading || fetchError || !coachId || handledSnap.current === at) return;
    handledSnap.current = at;
    const unlogged = slots.filter((x) => !cards[x.key]?.existingPhotoKey);
    const target = snap === 'next' ? unlogged[0] : unlogged.find((x) => x.key === snap);
    if (target) snapMeal(target.key);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [snap, at, loading, fetchError, coachId]);

  // Which sittings are logged today, for the meal-limit hero + progress bar.
  // Derived from `savedDescription` (server-confirmed: set on load and after
  // a successful save only) rather than the live-edited `description` field,
  // so a slice fills — and kcal-left drops — only once a save actually
  // persists, not on every keystroke. Home's `loggedMealTypes` derivation
  // (home.tsx) uses the equivalent `savedDescription` marker on its own
  // `mealEntries` state, so the two screens' kcal-left numbers agree.
  // parked: calorie tracker — future home-ring swipe widget (logic kept; not rendered)
  const loggedMealTypes: MealType[] = (['breakfast', 'lunch', 'dinner', 'snack'] as MealType[]).filter(
    (t) => slots.some((x) => x.meal_type === t && (cards[x.key]?.savedDescription ?? '').trim().length > 0)
  );
  const effectiveMealCap = mealCap(planMealBudget);
  const effectiveMealKcalMap = mealKcalMap(planMealBudget);
  const kcalLeft = computeKcalLeft(loggedMealTypes, effectiveMealCap, effectiveMealKcalMap);
  void kcalLeft;
  void effectiveMealCap;

  const { done: loggedCount, total: slotTotal } = completionCount(
    slots,
    slots.map((x) => ({ meal_type: x.meal_type, slot: x.slot, photo_key: cards[x.key]?.existingPhotoKey }))
  );
  // Today's menu shows its own original when it has one; otherwise the plan's attachment.
  const dayFile = menu.today?.file;
  const dayFileUrl = useDayFileUrl(API_BASE, session?.access_token, mealPlanId, dayFile ? menu.today!.name : null, dayMenus);
  const shownUrl = dayFile ? dayFileUrl : planFile ? planUrl : null;
  const isImagePlan = !!(dayFile ? dayFile.content_type : planFile?.contentType)?.startsWith('image/');

  return (
    <View style={{ flex: 1, backgroundColor: T.screenBg }}>
      <LinearGradient
        colors={T.washColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        style={{ flex: 1, backgroundColor: 'transparent' }}
      >
      <ScrollView
        contentContainerStyle={styles.container}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.primary} />
        }
      >
        <Text style={styles.heading}>Today's Meals</Text>

        {fetchError && (
          <View style={styles.errorBanner}>
            <Text style={styles.errorBannerText}>
              Could not load your data. Pull to retry.
            </Text>
          </View>
        )}

        {loading ? (
          <SkeletonGroup cards={4} cardHeight={130} />
        ) : (
          <>
            {/* parked: calorie tracker — future home-ring swipe widget
            <Card style={styles.limitCard}>
              <SectionLabel>TODAY'S MEAL LIMIT</SectionLabel>
              <View style={styles.mealHeroRow}>
                <Text style={styles.mealHeroNumber}>{kcalLeft}</Text>
                <Text style={styles.mealHeroUnit}>kcal left</Text>
              </View>
              <View style={styles.mealHeroBarTrack}>
                <View style={[styles.mealHeroBarFill, { width: `${Math.max(0, Math.min(100, (kcalLeft / effectiveMealCap) * 100))}%` }]} />
              </View>
            </Card>
            */}

            <Card style={styles.limitCard}>
              <View style={styles.trackerRow}>
                <CompletionRing done={loggedCount} total={slotTotal} size={72} />
                <View style={{ flex: 1 }}>
                  <SectionLabel>TODAY'S MEALS</SectionLabel>
                  <Text style={styles.mealHeroNumber}>
                    {loggedCount} of {slotTotal} logged
                  </Text>
                </View>
              </View>
            </Card>

            {planError && <Text style={styles.errorText}>{planError}</Text>}
            {shownUrl && (
              <Card style={styles.limitCard}>
                <SectionLabel>YOUR MEAL PLAN</SectionLabel>
                {isImagePlan ? (
                  <TouchableOpacity
                    onPress={() => setPlanFull(true)}
                    accessibilityRole="button"
                    accessibilityLabel="View meal plan full screen"
                  >
                    <FadeInImage uri={shownUrl} style={styles.planImage} />
                  </TouchableOpacity>
                ) : (
                  <Btn variant="primary" small onPress={() => Linking.openURL(shownUrl).catch(() => setPlanError('Could not open plan file. Try again.'))}>
                    Open PDF
                  </Btn>
                )}
              </Card>
            )}
            <Modal visible={planFull} transparent animationType="fade" onRequestClose={() => setPlanFull(false)}>
              <TouchableOpacity style={styles.overlay} activeOpacity={1} onPress={() => setPlanFull(false)}>
                {shownUrl && <Image source={{ uri: shownUrl }} style={styles.overlayImage} resizeMode="contain" />}
              </TouchableOpacity>
            </Modal>

            {menu.today && <DayMenuBar menus={dayMenus} today={menu.today} mode={menu.mode} onShuffle={menu.shuffle} onChoose={menu.choose} onAuto={menu.auto} />}

            {(menu.today ? slotsInMenuOrder(slots) : slots).map(({ key: type, label }) => {
            const card = cards[type] ?? emptyCard();
            const hasSavedDescription = card.description.trim().length > 0;
            const isFocused = focusedField === type;
            const showMutedTint = hasSavedDescription && !isFocused;
            const hasPhoto = !!card.photoUri || !!card.existingPhotoKey;

            return (
              <Card key={type} style={styles.mealCard}>
                <View style={styles.mealTitleRow}>
                  <Text style={styles.mealTitle}>{label}</Text>
                  {/* parked: calorie tracker — future home-ring swipe widget
                  <Text style={styles.mealKcalBudget}>{effectiveMealKcalMap[type]} kcal</Text> */}
                </View>

                {menu.today && <MenuLines lines={menu.today.slots[type]} />}

                <FieldLabel>{menu.today ? 'Note (optional)' : 'Description'}</FieldLabel>
                <TextInput
                  style={[
                    styles.input,
                    styles.multiline,
                    showMutedTint && styles.inputSaved,
                  ]}
                  value={card.description}
                  onChangeText={(v) => {
                    setCards((prev) => ({
                      ...prev,
                      [type]: {
                        ...prev[type],
                        description: v,
                        dirty: true,
                        success: false,
                        error: null,
                      },
                    }));
                  }}
                  onFocus={() => setFocusedField(type)}
                  onBlur={() => setFocusedField((f) => (f === type ? null : f))}
                  placeholder={`What did you have for ${label.toLowerCase()}?`}
                  placeholderTextColor={T.muted}
                  multiline
                  numberOfLines={3}
                  maxLength={1000}
                  textAlignVertical="top"
                />

                <View style={{ marginTop: 8 }}>
                  <FieldLabel>Meal Photo</FieldLabel>
                  {hasPhoto ? (
                    <View style={styles.photoRow}>
                      {card.photoUri ? (
                        <Image
                          source={{ uri: card.photoUri }}
                          style={styles.thumbnail}
                        />
                      ) : (
                        <View style={styles.photoChip}>
                          <ImageIcon size={16} color={T.onSurfaceVar} />
                          <Text style={styles.photoChipText}>Photo added</Text>
                        </View>
                      )}
                      <TouchableOpacity
                        style={styles.editPhotoButton}
                        onPress={() => handlePickPhoto(type)}
                        accessibilityRole="button"
                        accessibilityLabel={`Edit ${label.toLowerCase()} photo`}
                      >
                        <Pencil size={15} color={T.primary} />
                        <Text style={styles.editPhotoButtonText}>Edit</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View style={{ gap: 8 }}>
                      <Btn variant="primary" onPress={() => snapMeal(type)} disabled={card.saving} accessibilityLabel={`Take ${label} photo and save`}>
                        {`Snap ${label.toLowerCase()}`}
                      </Btn>
                      <TouchableOpacity style={styles.photoButton} onPress={() => handlePickPhoto(type)} accessibilityRole="button">
                        <Text style={styles.photoButtonText}>More options</Text>
                      </TouchableOpacity>
                    </View>
                  )}
                </View>

                {card.error !== null && (
                  <Text style={styles.errorText}>{card.error}</Text>
                )}

                <View style={styles.cardActionRow}>
                  <Pulse active={card.saving}>
                    <Btn
                      variant="primary"
                      small
                      onPress={() => handleSaveMeal(type)}
                      disabled={card.saving}
                      busy={card.saving}
                      accessibilityLabel={`Save ${label}`}
                      style={styles.saveButton}
                    >
                      {card.saving ? (
                        <ActivityIndicator color={T.onPrimary} size="small" />
                      ) : (
                        `Save ${label}`
                      )}
                    </Btn>
                  </Pulse>

                  <Animated.View
                    style={[
                      styles.successRow,
                      {
                        opacity: animFor(type),
                        transform: [
                          {
                            scale: T.reduceMotion
                              ? 1
                              : animFor(type).interpolate({
                                  inputRange: [0, 1],
                                  outputRange: [0.9, 1],
                                }),
                          },
                        ],
                      },
                    ]}
                  >
                    <Check size={16} color={T.success} strokeWidth={2.5} />
                    <Text style={styles.successText}>Saved</Text>
                  </Animated.View>
                </View>
              </Card>
              );
            })}
          </>
        )}
      </ScrollView>
      </KeyboardAvoidingView>
      <MealCamera visible={shooting !== null} onCapture={onShot} onClose={() => setShooting(null)} />
    </View>
  );
}

const makeStyles = (T: Theme) =>
  StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 24,
    paddingTop: 56,
    // Bottom padding clears the floating capsule tab bar (~64px tall,
    // floated `insets.bottom + 16` above the screen edge — see
    // (client)/_layout.tsx) plus breathing room for the largest expected
    // safe-area inset.
    paddingBottom: TAB_BAR_CLEARANCE,
    backgroundColor: 'transparent',
  },
  heading: {
    fontSize: 22,
    fontFamily: fontFamily.headingExtraBold,
    fontWeight: '800',
    color: T.onSurface,
    marginBottom: 20,
  },
  loadingIndicator: {
    marginTop: 40,
  },
  errorBanner: {
    backgroundColor: T.redBg,
    borderRadius: 8,
    padding: 12,
    marginBottom: 16,
  },
  errorBannerText: {
    color: T.red,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 14,
  },
  // Card's own 24px radius/frosted-fill/border (lib/design-system.tsx) is
  // left unmodified here — only spacing overrides, same as mealCard below.
  limitCard: {
    marginBottom: 18,
  },
  mealHeroRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginTop: 6,
    marginBottom: 8,
  },
  mealHeroNumber: {
    fontFamily: fontFamily.headingExtraBold,
    fontWeight: '800',
    fontSize: 34,
    color: T.onSurface,
  },
  mealHeroUnit: {
    fontSize: 13,
    fontFamily: fontFamily.bodyMedium,
    color: T.muted,
  },
  mealHeroBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: T.surfaceLow,
    overflow: 'hidden',
  },
  mealHeroBarFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: T.primary,
  },
  trackerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  planImage: {
    width: '100%',
    height: 220,
    marginTop: 8,
    borderRadius: 8,
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.92)',
    justifyContent: 'center',
  },
  overlayImage: {
    width: '100%',
    height: '90%',
  },
  mealCard: {
    marginBottom: 18,
  },
  mealTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  mealTitle: {
    fontSize: 16,
    fontFamily: fontFamily.headingBold,
    fontWeight: '700',
    color: T.onSurface,
  },
  mealKcalBudget: {
    fontSize: 12,
    fontFamily: fontFamily.bodyMedium,
    color: T.muted,
  },
  input: {
    ...inputStyleFor(T),
    marginBottom: 8,
  },
  multiline: {
    minHeight: 72,
    paddingTop: 10,
    textAlignVertical: 'top',
  },
  inputSaved: {
    backgroundColor: T.surfaceLow,
    color: T.onSurfaceVar,
    borderBottomColor: T.border,
  },
  photoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 4,
  },
  thumbnail: {
    width: 72,
    height: 72,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: T.border,
  },
  photoChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 8,
    backgroundColor: T.surfaceLow,
  },
  photoChipText: {
    fontSize: 13,
    fontFamily: fontFamily.bodyMedium,
    color: T.onSurfaceVar,
  },
  editPhotoButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: T.border,
    backgroundColor: T.surfaceHigh,
  },
  editPhotoButtonText: {
    fontSize: 13,
    fontFamily: fontFamily.bodyMedium,
    color: T.primary,
  },
  photoButton: {
    borderWidth: 1,
    borderColor: T.border,
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    backgroundColor: T.surfaceLow,
  },
  photoButtonText: {
    fontSize: 14,
    fontFamily: fontFamily.bodyMedium,
    color: T.onSurfaceVar,
  },
  errorText: {
    color: T.red,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 13,
    marginTop: 8,
    lineHeight: 18,
  },
  cardActionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  saveButton: {
    alignSelf: 'flex-start',
  },
  successRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  successText: {
    color: T.success,
    fontFamily: fontFamily.bodySemiBold,
    fontSize: 14,
    fontWeight: '600',
  },
});
