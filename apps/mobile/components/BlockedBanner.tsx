import React, { useMemo } from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Lock } from 'lucide-react-native';
import { useTheme, fontFamily } from '../lib/design-system';

export default function BlockedBanner({ title, body }: { title: string; body: string }) {
  const T = useTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        box: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 16, backgroundColor: T.tile, marginBottom: 14, borderWidth: 1.5, borderColor: T.orange },
        title: { color: T.ink, fontSize: 15, fontFamily: fontFamily.bodyBold },
        body: { color: T.inkSub, fontSize: 13, fontFamily: fontFamily.bodyMedium, marginTop: 2 },
      }),
    [T]
  );
  return (
    <View style={styles.box} accessibilityRole="alert" accessibilityLabel={`${title}. ${body}`}>
      <Lock size={20} color={T.orange} />
      <View style={{ flex: 1 }}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
      </View>
    </View>
  );
}
