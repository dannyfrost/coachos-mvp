import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Check } from 'lucide-react-native';
import { useTheme, fontFamily } from '../lib/design-system';
import { PressableScale } from './PressableScale';

export type TaskTile = {
  id: string;
  label: string;
  /** Big value line, e.g. "81.4 kg" or "6,210". */
  value: string;
  /** Small line under the value: delta, hint or "Not yet". */
  sub: string;
  done: boolean;
  onPress: () => void;
};

/** Three equal tiles: weigh in, meals, steps. Done tiles turn solid accent. */
export default function TaskTiles({ tiles }: { tiles: TaskTile[] }) {
  const T = useTheme();
  const styles = useMemo(() => makeStyles(T), [T]);
  return (
    <View style={styles.row}>
      {tiles.map((t) => (
        <PressableScale
          key={t.id}
          onPress={t.onPress}
          accessibilityRole="button"
          accessibilityLabel={`${t.label}, ${t.done ? 'done' : 'not done'}. ${t.value}. ${t.sub}`}
          style={[styles.tile, t.done && styles.tileDone]}
        >
          <View style={styles.head}>
            <Text style={[styles.label, t.done && styles.onDone]}>{t.label}</Text>
            {t.done && <Check size={14} color={T.onAccent} strokeWidth={3} />}
          </View>
          <Text style={[styles.value, t.done && styles.onDone]} numberOfLines={1} adjustsFontSizeToFit>
            {t.value}
          </Text>
          <Text style={[styles.sub, t.done && styles.onDone]} numberOfLines={2}>
            {t.sub}
          </Text>
        </PressableScale>
      ))}
    </View>
  );
}

const makeStyles = (T: ReturnType<typeof useTheme>) =>
  StyleSheet.create({
    row: { flexDirection: 'row', gap: 10, marginBottom: 14 },
    tile: {
      flex: 1,
      minHeight: 112,
      borderRadius: 18,
      padding: 12,
      backgroundColor: T.tile,
      justifyContent: 'space-between',
    },
    tileDone: { backgroundColor: T.accent },
    head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    label: { color: T.inkSub, fontSize: 12, fontFamily: fontFamily.bodySemiBold },
    value: { color: T.ink, fontSize: 20, fontFamily: fontFamily.headingExtraBold },
    sub: { color: T.inkSub, fontSize: 11, fontFamily: fontFamily.bodyMedium },
    onDone: { color: T.onAccent },
  });
