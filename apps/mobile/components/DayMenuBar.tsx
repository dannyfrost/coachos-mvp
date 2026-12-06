import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { List, LucideIcon, Shuffle, Zap } from 'lucide-react-native';
import { Card, fontFamily, useTheme } from '../lib/design-system';
import { DayMenu } from '../lib/dayMenus';
import type { MenuMode } from '../lib/useDayMenu';
import { PressableScale } from './PressableScale';

/** Today's menu card: name, daily target, and Auto / Shuffle / Choose. */
export default function DayMenuBar({
  menus, today, mode, detail, kcalTarget, onAuto, onShuffle, onChoose,
}: {
  menus: DayMenu[];
  today: DayMenu;
  mode: MenuMode;
  detail: string;
  /** Coach-set daily cap; omitted when the plan has no budget. */
  kcalTarget?: number;
  onAuto: () => void;
  onShuffle: () => void;
  onChoose: (name: string) => void;
}) {
  const T = useTheme();
  const [open, setOpen] = useState(false);
  const chip = (label: string, selected: boolean, onPress: () => void, Icon?: LucideIcon) => {
    const color = selected ? T.onPrimary : T.muted;
    return (
      <PressableScale
        key={label}
        onPress={onPress}
        accessibilityRole="button"
        accessibilityState={{ selected }}
        hitSlop={6}
        style={[styles.chip, { borderColor: selected ? T.primary : T.cardBorder, backgroundColor: selected ? T.primary : 'transparent' }]}
      >
        {Icon && <Icon size={14} color={color} />}
        <Text style={[styles.chipText, { color }]}>{label}</Text>
      </PressableScale>
    );
  };
  return (
    <Card style={styles.card}>
      <View style={styles.head}>
        <View style={{ flex: 1 }}>
          <Text style={[styles.eyebrow, { color: T.muted }]}>Today's menu</Text>
          <Text style={[styles.title, { color: T.onSurface }]}>{today.name}</Text>
          <Text style={[styles.small, { color: T.muted }]}>{detail}</Text>
        </View>
        {kcalTarget !== undefined && (
          <View style={{ alignItems: 'flex-end' }}>
            <Text style={[styles.kcal, { color: T.onSurface }]}>{kcalTarget.toLocaleString('en-US')}</Text>
            <Text style={[styles.small, { color: T.muted }]}>kcal target</Text>
          </View>
        )}
      </View>
      {menus.length > 1 && (
        <View style={styles.row}>
          {chip('Auto', mode === 'auto' && !open, () => { setOpen(false); onAuto(); }, Zap)}
          {chip('Shuffle', mode === 'shuffle' && !open, () => { setOpen(false); onShuffle(); }, Shuffle)}
          {chip('Choose', mode === 'choose' || open, () => setOpen((v) => !v), List)}
        </View>
      )}
      {open && (
        <View style={styles.row}>
          {menus.map((m) => chip(m.name, m.name === today.name, () => { setOpen(false); onChoose(m.name); }))}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginBottom: 14 },
  head: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  eyebrow: { fontSize: 11, letterSpacing: 1, textTransform: 'uppercase', fontFamily: fontFamily.bodyBold, fontWeight: '700' },
  title: { fontSize: 20, marginTop: 4, fontFamily: fontFamily.headingBold, fontWeight: '700' },
  small: { fontSize: 12, marginTop: 2, fontFamily: fontFamily.bodyRegular },
  kcal: { fontSize: 18, fontFamily: fontFamily.headingBold, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 14 },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 13, paddingVertical: 9, borderRadius: 999, borderWidth: 1 },
  chipText: { fontSize: 12, fontFamily: fontFamily.bodySemiBold, fontWeight: '600' },
});
