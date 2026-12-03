import { StyleSheet, Text, View } from 'react-native';
import { fontFamily, useTheme } from '../lib/design-system';
import { splitLine } from '../lib/dayMenus';

/** What to eat in one slot: one bullet per food, amount bold on the right. */
export default function MenuLines({ lines }: { lines?: string[] }) {
  const T = useTheme();
  if (!lines?.length) return null;
  return (
    <View style={styles.list}>
      {lines.map((line, i) => {
        const { qty, food } = splitLine(line);
        return (
          <View key={i} style={styles.row}>
            <View style={[styles.dot, { backgroundColor: T.primary }]} />
            <Text style={[styles.food, { color: T.onSurface }]}>{food}</Text>
            {qty ? <Text style={[styles.qty, { color: T.primary }]}>{qty}</Text> : null}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: 8, marginBottom: 14 },
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: 10 },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 8 },
  food: { flex: 1, fontSize: 16, lineHeight: 22, fontFamily: fontFamily.bodyMedium },
  qty: { fontSize: 16, lineHeight: 22, fontFamily: fontFamily.bodyBold, fontWeight: '700' },
});
