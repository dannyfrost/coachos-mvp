import React, { useMemo } from 'react';
import { View, Text, StyleSheet, ActivityIndicator } from 'react-native';
import { Lock } from 'lucide-react-native';
import { useTheme, fontFamily } from '../lib/design-system';
import { PressableScale } from './PressableScale';

export type TaskTile = {
  id: string;
  label: string;
  /** Big value line, e.g. "81.4 kg" or "6,210". */
  value: string;
  /** Small line under the value. */
  sub: string;
  done: boolean;
  onPress: () => void;
  warn?: boolean;
  locked?: boolean;
  busy?: boolean;
};

/** Wide weigh-in tile with a camera lens on top, the others side by side. Done tiles turn gold. */
export default function TaskTiles({ tiles }: { tiles: TaskTile[] }) {
  const T = useTheme();
  const styles = useMemo(() => makeStyles(T), [T]);
  const [wide, ...rest] = tiles;

  const render = (t: TaskTile, isWide: boolean) => {
    const done = t.done && !t.locked;
    const dark = isWide && !done && !t.locked;
    const text = [done && styles.onDone, dark && styles.onDark];
    return (
      <PressableScale
        key={t.id}
        onPress={t.onPress}
        disabled={t.locked || t.busy}
        accessibilityRole="button"
        accessibilityState={{ disabled: !!t.locked, busy: !!t.busy }}
        accessibilityLabel={`${t.label}, ${t.done ? 'done' : 'not done'}. ${t.value}. ${t.sub}`}
        style={[
          styles.tile,
          isWide ? styles.wide : styles.half,
          dark && styles.dark,
          t.locked && styles.locked,
          done && styles.done,
          t.warn && styles.warn,
        ]}
      >
        <View style={isWide ? { flex: 1 } : null}>
          <Text style={[styles.label, text]}>{done ? `${t.label} ✓` : t.label}</Text>
          <Text style={[styles.value, text]} numberOfLines={1} adjustsFontSizeToFit>
            {t.value}
          </Text>
          <Text style={[styles.sub, done && styles.subDone, dark && styles.subDark]} numberOfLines={2}>
            {t.sub}
          </Text>
        </View>
        {isWide && (
          <View style={[styles.lens, done && styles.lensDone, t.locked && styles.lensLocked]}>
            {t.locked ? (
              <Lock size={22} color={T.inkSub} />
            ) : t.busy ? (
              <ActivityIndicator color={T.accent} />
            ) : null}
          </View>
        )}
      </PressableScale>
    );
  };

  return (
    <View style={styles.grid}>
      {render(wide, true)}
      <View style={styles.row}>{rest.map((t) => render(t, false))}</View>
    </View>
  );
}

const makeStyles = (T: ReturnType<typeof useTheme>) =>
  StyleSheet.create({
    grid: { gap: 10 },
    row: { flexDirection: 'row', gap: 10 },
    tile: { borderRadius: 26, paddingHorizontal: 16, paddingVertical: 14, backgroundColor: T.tile },
    half: { flex: 1 },
    wide: { flexDirection: 'row', alignItems: 'center', gap: 12 },
    dark: { backgroundColor: T.scheme === 'dark' ? '#05071a' : '#111634' },
    locked: { backgroundColor: T.tileLow },
    done: { backgroundColor: T.gold },
    warn: { borderWidth: 3, borderColor: T.orange },
    label: { color: T.ink, fontSize: 13, fontFamily: fontFamily.bodyBold },
    value: { color: T.ink, fontSize: 30, fontFamily: fontFamily.headingExtraBold, letterSpacing: -0.8 },
    sub: { color: T.inkSub, fontSize: 12, fontFamily: fontFamily.bodyMedium },
    onDone: { color: T.onGold },
    subDone: { color: '#3d3410' },
    onDark: { color: '#fff' },
    subDark: { color: '#c3c8f0' },
    lens: {
      width: 62,
      height: 62,
      borderRadius: 31,
      backgroundColor: '#fff',
      borderWidth: 6,
      borderColor: T.accent,
      alignItems: 'center',
      justifyContent: 'center',
    },
    lensDone: { backgroundColor: '#111634', borderWidth: 0 },
    lensLocked: { backgroundColor: T.tile, borderColor: T.track },
  });
