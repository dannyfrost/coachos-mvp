import React, { useEffect, useMemo } from 'react';
import { Modal, View, Text, StyleSheet, Pressable } from 'react-native';
import Reanimated, { FadeIn, ZoomIn } from 'react-native-reanimated';
import { useTheme, fontFamily } from '../lib/design-system';
import { notify, Haptics } from '../lib/haptics';

type Props = { visible: boolean; streak: number; onClose: () => void };

/** Gold bonus screen: all three tasks done and the log submitted. */
export default function PerfectDay({ visible, streak, onClose }: Props) {
  const T = useTheme();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        root: { flex: 1, backgroundColor: T.gold, alignItems: 'center', justifyContent: 'center', padding: 32 },
        kicker: { color: T.onGold, fontSize: 16, fontFamily: fontFamily.bodyBold, letterSpacing: 2 },
        num: { color: T.onGold, fontSize: 168, lineHeight: 180, fontFamily: fontFamily.headingExtraBold },
        sub: { color: T.onGold, fontSize: 18, fontFamily: fontFamily.bodySemiBold, textAlign: 'center' },
        btn: { marginTop: 36, backgroundColor: T.onGold, borderRadius: 16, paddingVertical: 14, paddingHorizontal: 40 },
        btnText: { color: T.gold, fontSize: 16, fontFamily: fontFamily.bodyBold },
      }),
    [T]
  );
  useEffect(() => {
    if (visible) notify(Haptics.NotificationFeedbackType.Success);
  }, [visible]);

  return (
    <Modal visible={visible} animationType="none" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.root} accessibilityViewIsModal>
        <Reanimated.View
          entering={T.reduceMotion ? undefined : FadeIn.duration(250)}
          style={{ alignItems: 'center' }}
        >
          <Text style={styles.kicker}>PERFECT DAY</Text>
          <Reanimated.Text
            entering={T.reduceMotion ? undefined : ZoomIn.springify().damping(14)}
            style={styles.num}
            accessibilityLabel={`${streak} day streak`}
          >
            {streak}
          </Reanimated.Text>
          <Text style={styles.sub}>day streak. All three tasks done.</Text>
        </Reanimated.View>
        <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={styles.btn}>
          <Text style={styles.btnText}>Nice</Text>
        </Pressable>
      </View>
    </Modal>
  );
}
