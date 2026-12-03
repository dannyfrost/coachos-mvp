import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { fontFamily, useTheme } from '../lib/design-system';
import { DayMenu } from '../lib/dayMenus';
import type { MenuMode } from '../lib/useDayMenu';
import { PressableScale } from './PressableScale';

/** Today's menu name with Auto / Shuffle / Choose. */
export default function DayMenuBar({
  menus, today, mode, onAuto, onShuffle, onChoose,
}: {
  menus: DayMenu[];
  today: DayMenu;
  mode: MenuMode;
  onAuto: () => void;
  onShuffle: () => void;
  onChoose: (name: string) => void;
}) {
  const T = useTheme();
  const [open, setOpen] = useState(false);
  const chip = (label: string, selected: boolean, onPress: () => void) => (
    <PressableScale
      key={label}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      style={[styles.chip, { borderColor: selected ? T.primary : T.cardBorder, backgroundColor: selected ? T.primaryLight : 'transparent' }]}
    >
      <Text style={[styles.chipText, { color: selected ? T.primary : T.onSurfaceVar }]}>{label}</Text>
    </PressableScale>
  );
  if (menus.length < 2) return <Text style={[styles.title, { color: T.onSurface }]}>{today.name}</Text>;
  return (
    <View style={styles.wrap}>
      <Text style={[styles.title, { color: T.onSurface }]}>Today · {today.name}</Text>
      <View style={styles.row}>
        {chip('Auto', mode === 'auto' && !open, () => { setOpen(false); onAuto(); })}
        {chip('Shuffle', mode === 'shuffle' && !open, () => { setOpen(false); onShuffle(); })}
        {chip('Choose', mode === 'choose' || open, () => setOpen((v) => !v))}
      </View>
      {open && (
        <View style={styles.row}>
          {menus.map((m) => chip(m.name, m.name === today.name, () => { setOpen(false); onChoose(m.name); }))}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: 10, marginBottom: 16 },
  title: { fontSize: 18, fontFamily: fontFamily.headingBold, fontWeight: '700' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { paddingHorizontal: 16, paddingVertical: 11, borderRadius: 22, borderWidth: 1 },
  chipText: { fontSize: 14, fontFamily: fontFamily.bodySemiBold, fontWeight: '600' },
});
