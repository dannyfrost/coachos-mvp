import { StyleSheet, Text } from 'react-native';
import { fontFamily, useTheme } from '../lib/design-system';
import { splitLine } from '../lib/dayMenus';

/** What to eat in one slot: foods on one wrapping line, amounts bold. */
export default function MenuLines({ lines }: { lines?: string[] }) {
  const T = useTheme();
  if (!lines?.length) return null;
  return (
    <Text style={[styles.line, { color: T.muted }]}>
      {lines.map((line, i) => {
        const { qty, food } = splitLine(line);
        return (
          <Text key={i}>
            {i > 0 ? ' · ' : ''}
            {food}
            {qty ? <Text style={[styles.qty, { color: T.onSurfaceVar }]}>{` ${qty}`}</Text> : null}
          </Text>
        );
      })}
    </Text>
  );
}

const styles = StyleSheet.create({
  line: { marginTop: 2, fontSize: 13, lineHeight: 19, fontFamily: fontFamily.bodyRegular },
  qty: { fontFamily: fontFamily.bodyBold, fontWeight: '700' },
});
