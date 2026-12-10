import React, { useMemo } from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { useTheme, fontFamily } from '../lib/design-system';

/** Banner above the tiles. Amber by default, red for a blocked account. */
export default function BlockedBanner({
  body,
  red,
  action,
  onAction,
}: {
  body: string;
  red?: boolean;
  action?: string;
  onAction?: () => void;
}) {
  const T = useTheme();
  const styles = useMemo(() => {
    const dark = T.scheme === 'dark';
    const bg = red ? (dark ? '#4a1d1a' : '#ffe3df') : dark ? '#3a3213' : '#fff3d6';
    const fg = red ? (dark ? '#ffc9c3' : '#7a1d12') : dark ? '#ffe9a8' : '#3d3410';
    return StyleSheet.create({
      box: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 11, paddingHorizontal: 14, borderRadius: 20, backgroundColor: bg },
      body: { flex: 1, color: fg, fontSize: 13, fontFamily: fontFamily.bodyBold },
      btn: { minHeight: 32, justifyContent: 'center', paddingHorizontal: 12, borderRadius: 99, backgroundColor: dark ? T.tile : '#fff' },
      btnText: { color: dark ? T.ink : '#111634', fontSize: 12, fontFamily: fontFamily.headingExtraBold },
    });
  }, [T, red]);
  return (
    <View style={styles.box} accessibilityRole="alert">
      <Text style={styles.body}>{body}</Text>
      {action ? (
        <TouchableOpacity onPress={onAction} accessibilityRole="button" style={styles.btn} hitSlop={8}>
          <Text style={styles.btnText}>{action}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}
