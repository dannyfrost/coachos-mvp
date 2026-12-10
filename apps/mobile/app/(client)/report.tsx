import { useState, useCallback, useMemo } from 'react';
import {
  View,
  Text,
  ScrollView,
  RefreshControl,
  ActivityIndicator,
  StyleSheet,
  Linking,
} from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ArrowDown, ArrowUp } from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { createMobileSupabaseClient } from '@coaching/supabase/mobile';
import WeightTrendChart from '../../components/WeightTrendChart';
import StepsBarChart from '../../components/StepsBarChart';
import LoggingHeatmap from '../../components/LoggingHeatmap';
import { fetchStreak } from '../../lib/streak';
import {
  Theme,
  useTheme,
  fontFamily,
  Btn,
  StatusWord,
  SectionLabel,
  TAB_BAR_CLEARANCE,
} from '../../lib/design-system';
import { SkeletonGroup } from '../../components/Skeleton';

const API_BASE = process.env.EXPO_PUBLIC_API_BASE_URL ?? '';

type DailyLogRow = {
  log_date: string;
  steps: number | null;
  weight: number | null;
};

type PlanRow = {
  plan_id: string;
  status: string;
  assigned_at: string;
  plan_type: string;
  plans: {
    title: string;
    content: {
      body?: string;
      file?: {
        path?: string;
        filename?: string;
        content_type?: string;
        size?: number;
      };
    } | null;
  } | null;
};

type AbsenceEventRow = {
  id: string;
  trigger_date: string;
  level: string;
  action_taken: string;
  resolved_at: string | null;
};

function fmtDate(dateStr: string): string {
  const d = new Date(dateStr);
  return d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short' });
}

export default function ReportScreen() {
  const T = useTheme();
  const styles = useMemo(() => makeStyles(T), [T]);
  const [loading, setLoading] = useState(true);
  const [fetchError, setFetchError] = useState(false);
  const [logs, setLogs] = useState<DailyLogRow[]>([]);
  const [streak, setStreak] = useState(0);
  const [activePlan, setActivePlan] = useState<PlanRow | null>(null);
  const [absenceEvents, setAbsenceEvents] = useState<AbsenceEventRow[]>([]);
  const [session, setSession] = useState<{ access_token: string } | null>(null);

  const [openingPlan, setOpeningPlan] = useState(false);
  const [planError, setPlanError] = useState<string | null>(null);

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
    setSession({ access_token: sess.access_token });

    try {
      const [logsResult, planResult, absenceResult] = await Promise.all([
        supabase
          .from('daily_logs')
          .select('log_date, steps, weight')
          .eq('client_id', uid)
          .order('log_date', { ascending: false })
          .limit(14),
        supabase
          .from('plan_assignments')
          .select(
            'plan_id, status, assigned_at, plan_type, plans!plan_assignments_plan_id_fkey(title, content)'
          )
          .eq('status', 'active')
          .order('assigned_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('absence_events')
          .select('id, trigger_date, level, action_taken, resolved_at')
          .order('created_at', { ascending: false })
          .limit(10),
      ]);

      if (logsResult.error || absenceResult.error) {
        setFetchError(true);
      }

      void fetchStreak(supabase, uid).then((n) => {
        if (n !== null) setStreak(n);
      });
      setLogs(((logsResult.data ?? []) as DailyLogRow[]).reverse());
      setActivePlan((planResult.data as unknown as PlanRow | null) ?? null);
      setAbsenceEvents((absenceResult.data ?? []) as AbsenceEventRow[]);
    } catch {
      setFetchError(true);
    } finally {
      setLoading(false);
    }
  }, []);

  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await loadData({ silent: true });
    setRefreshing(false);
  }, [loadData]);

  useFocusEffect(
    useCallback(() => {
      loadData({ silent: true });
    }, [loadData])
  );

  const handleOpenPlan = async () => {
    if (!activePlan?.plan_id || !session?.access_token) return;
    setOpeningPlan(true);
    setPlanError(null);

    try {
      const res = await fetch(`${API_BASE}/api/plans/download-url`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ plan_id: activePlan.plan_id }),
      });

      if (!res.ok) {
        setPlanError('Could not open plan file. Try again.');
        return;
      }

      const { signed_url } = (await res.json()) as { signed_url?: string };
      if (signed_url) {
        await Linking.openURL(signed_url);
      } else {
        setPlanError('Could not open plan file. Try again.');
      }
    } catch {
      setPlanError('Could not open plan file. Try again.');
    } finally {
      setOpeningPlan(false);
    }
  };

  const weightPoints = logs.map((l) => ({ date: l.log_date, value: l.weight }));
  const stepsPoints = logs.map((l) => ({ date: l.log_date, value: l.steps }));

  // Derived from the already-fetched (up to 14) recent logs.
  const weights = logs.filter((l) => l.weight !== null) as (DailyLogRow & { weight: number })[];
  const curWeight = weights.length ? weights[weights.length - 1].weight : null;
  const weightDelta = weights.length > 1 ? curWeight! - weights[0].weight : null;
  const last7 = new Set<string>();
  for (let i = 0; i < 7; i++) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    last7.add(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    );
  }
  const loggedPct = Math.round((logs.filter((l) => last7.has(l.log_date)).length / 7) * 100);
  const weekSteps = logs.filter((l) => last7.has(l.log_date) && l.steps !== null).map((l) => l.steps as number);
  const stepsTotal = weekSteps.reduce((a, b) => a + b, 0);
  const stepsAvg = weekSteps.length ? Math.round(stepsTotal / weekSteps.length) : null;

  return (
    <View style={{ flex: 1, backgroundColor: T.screenBg }}>
      <LinearGradient
        colors={T.washColors}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <ScrollView
        contentContainerStyle={styles.container}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={onRefresh} tintColor={T.primary} />
        }
      >
      <Text style={styles.heading}>Progress</Text>
      <Text style={styles.subtitle}>
        {activePlan?.plans?.title ?? 'Last 14 days'}
      </Text>

      {fetchError && (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>
            Could not load your data. Pull to retry.
          </Text>
        </View>
      )}

      {loading ? (
        <SkeletonGroup cards={3} cardHeight={170} />
      ) : (
        <>
          {/* ── Weight (glass card, big stat + trend) ── */}
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Weight</Text>
            <View style={styles.bigRow}>
              <Text style={styles.bigStat}>{curWeight !== null ? curWeight.toFixed(1) : '—'}</Text>
              {curWeight !== null && <Text style={styles.bigUnit}>kg</Text>}
            </View>
            {weightDelta !== null && (
              <View style={[styles.deltaPill, weightDelta > 0 && { backgroundColor: T.redBg }]}>
                {weightDelta <= 0 ? (
                  <ArrowDown size={12} color={T.success} strokeWidth={2.5} accessibilityLabel="Down" />
                ) : (
                  <ArrowUp size={12} color={T.red} strokeWidth={2.5} accessibilityLabel="Up" />
                )}
                <Text style={[styles.deltaText, weightDelta > 0 && { color: T.red }]}>
                  {Math.abs(weightDelta).toFixed(1)} kg over your last 14 logs
                </Text>
              </View>
            )}
            <WeightTrendChart points={weightPoints} />
          </View>

          {/* ── KPIs ── */}
          <View style={styles.kpiRow}>
            <View style={styles.kpiCard}>
              <Text style={styles.cardLabel}>Streak</Text>
              <View style={styles.bigRow}>
                <Text style={styles.kpiStat}>{streak}</Text>
                <Text style={styles.bigUnit}>{streak === 1 ? 'day' : 'days'}</Text>
              </View>
            </View>
            <View style={styles.kpiCard}>
              <Text style={styles.cardLabel}>Logged this week</Text>
              <View style={styles.bigRow}>
                <Text style={styles.kpiStat}>{loggedPct}</Text>
                <Text style={styles.bigUnit}>%</Text>
              </View>
              <View style={styles.barBg}>
                <View style={[styles.barFill, { width: `${loggedPct}%` }]} />
              </View>
            </View>
          </View>

          {/* ── Steps this week ── */}
          <View style={styles.card}>
            <Text style={styles.cardLabel}>Steps this week</Text>
            <StepsBarChart points={stepsPoints.slice(-7)} />
            <View style={styles.stepsFooter}>
              <Text style={styles.planMeta}>
                Avg {stepsAvg !== null ? stepsAvg.toLocaleString() : '—'}
              </Text>
              <Text style={styles.planMeta}>
                Total {weekSteps.length ? stepsTotal.toLocaleString() : '—'}
              </Text>
            </View>
          </View>

          {/* ── 7-Day Logging Consistency Heatmap ── */}
          <SectionLabel style={styles.sectionHeader}>CONSISTENCY</SectionLabel>
          <View style={styles.card}>
            <LoggingHeatmap logs={logs} />
          </View>

          {/* ── Current Plan ── */}
          <SectionLabel style={styles.sectionHeader}>CURRENT PLAN</SectionLabel>
          <View style={styles.card}>
            {activePlan ? (
              <>
                <Text style={styles.planTitle}>
                  {activePlan.plans?.title ?? 'Untitled plan'}
                </Text>
                <Text style={styles.planMeta}>
                  {activePlan.plan_type} · assigned {fmtDate(activePlan.assigned_at)}
                </Text>
                {activePlan.plans?.content?.file && (
                  <View style={styles.planFileSection}>
                    <Btn
                      variant="primary"
                      small
                      onPress={handleOpenPlan}
                      disabled={openingPlan}
                      busy={openingPlan}
                      accessibilityLabel="View plan file"
                      style={styles.viewPlanButton}
                    >
                      {openingPlan ? (
                        <ActivityIndicator size="small" color={T.onPrimary} />
                      ) : (
                        'View Plan'
                      )}
                    </Btn>
                    {planError !== null && (
                      <Text style={styles.planErrorText}>{planError}</Text>
                    )}
                  </View>
                )}
              </>
            ) : (
              <Text style={styles.emptyText}>No active plan assigned.</Text>
            )}
          </View>

          {/* ── Absence / Check-in Alerts ── */}
          <SectionLabel style={styles.sectionHeader}>
            ABSENCE / CHECK-IN ALERTS
          </SectionLabel>
          {absenceEvents.length === 0 ? (
            <View style={styles.card}>
              <Text style={styles.emptyText}>No alerts on your account.</Text>
            </View>
          ) : (
            absenceEvents.map((e) => (
              <View key={e.id} style={[styles.card, styles.alertCard]}>
                <View style={styles.alertHeaderRow}>
                  <StatusWord status={e.level} />
                  <Text style={styles.alertTitle}>
                    {e.action_taken.replace(/_/g, ' ')}
                  </Text>
                </View>
                <Text style={styles.planMeta}>
                  triggered {fmtDate(e.trigger_date)}
                  {e.resolved_at
                    ? ` · resolved ${fmtDate(e.resolved_at)}`
                    : ' · open'}
                </Text>
              </View>
            ))
          )}
        </>
      )}
      </ScrollView>
    </View>
  );
}

const makeStyles = (T: Theme) =>
  StyleSheet.create({
  container: {
    flexGrow: 1,
    padding: 20,
    paddingTop: 52,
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
    color: T.ink,
    marginBottom: 4,
  },
  subtitle: {
    fontSize: 13,
    fontFamily: fontFamily.bodyMedium,
    color: T.inkSub,
    marginBottom: 16,
  },
  cardLabel: {
    fontSize: 12,
    fontFamily: fontFamily.bodyBold,
    fontWeight: '700',
    color: T.inkSub,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 6 },
  bigStat: {
    fontSize: 44,
    fontFamily: fontFamily.headingExtraBold,
    fontWeight: '800',
    color: T.ink,
  },
  kpiStat: {
    fontSize: 28,
    fontFamily: fontFamily.headingExtraBold,
    fontWeight: '800',
    color: T.ink,
  },
  bigUnit: { fontSize: 14, fontFamily: fontFamily.bodyMedium, color: T.inkSub },
  deltaPill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: T.successBg,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginTop: 6,
    marginBottom: 8,
  },
  deltaText: { fontSize: 12, fontFamily: fontFamily.bodySemiBold, fontWeight: '600', color: T.success },
  kpiRow: { flexDirection: 'row', gap: 12, marginBottom: 12 },
  kpiCard: { flex: 1, backgroundColor: T.sheet, borderRadius: 20, padding: 16 },
  barBg: {
    height: 4,
    borderRadius: 2,
    backgroundColor: T.track,
    overflow: 'hidden',
    marginTop: 8,
  },
  barFill: { height: '100%', backgroundColor: T.accent, borderRadius: 2 },
  stepsFooter: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 4 },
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
  sectionHeader: {
    marginTop: 16,
    marginBottom: 8,
  },
  card: {
    marginBottom: 12,
    backgroundColor: T.sheet,
    borderRadius: 20,
    padding: 16,
  },
  alertCard: {
    marginBottom: 10,
  },
  alertHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  alertTitle: {
    fontSize: 14,
    fontFamily: fontFamily.headingBold,
    fontWeight: '700',
    color: T.ink,
    textTransform: 'capitalize',
  },
  emptyText: {
    fontSize: 13,
    fontFamily: fontFamily.bodyRegular,
    color: T.inkSub,
  },
  planTitle: {
    fontSize: 15,
    fontFamily: fontFamily.headingBold,
    fontWeight: '700',
    color: T.ink,
  },
  planMeta: {
    fontSize: 12,
    fontFamily: fontFamily.bodyMedium,
    color: T.inkSub,
    marginTop: 4,
  },
  planFileSection: {
    marginTop: 12,
  },
  viewPlanButton: {
    alignSelf: 'flex-start',
  },
  planErrorText: {
    color: T.red,
    fontFamily: fontFamily.bodyMedium,
    fontSize: 13,
    marginTop: 6,
  },
});
