import { useRef, useState } from 'react';
import { ActivityIndicator, Modal, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions } from 'expo-camera';
import * as ImageManipulator from 'expo-image-manipulator';
import { X } from 'lucide-react-native';
import { selection } from '../lib/haptics';

/** One tap on the shutter hands the photo back: no system confirm screen, no crop. */
export default function MealCamera({
  visible,
  onCapture,
  onClose,
}: {
  visible: boolean;
  onCapture: (uri: string) => void;
  onClose: () => void;
}) {
  const [perm, requestPerm] = useCameraPermissions();
  const cam = useRef<CameraView>(null);
  const [busy, setBusy] = useState(false);

  const shoot = async () => {
    if (!cam.current || busy) return;
    setBusy(true);
    try {
      const pic = await cam.current.takePictureAsync({ quality: 0.8 });
      if (!pic?.uri) return;
      // Keep uploads small on slow connections.
      const small = await ImageManipulator.manipulateAsync(pic.uri, [{ resize: { width: 1280 } }], {
        compress: 0.7,
        format: ImageManipulator.SaveFormat.JPEG,
      });
      selection();
      onCapture(small.uri);
    } catch {
      // The camera stays open; the user can press the shutter again.
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose} statusBarTranslucent>
      <View style={styles.fill}>
        {perm?.granted ? (
          <>
            {visible && <CameraView ref={cam} style={styles.fill} facing="back" />}
            <TouchableOpacity style={styles.shutter} onPress={shoot} disabled={busy} accessibilityRole="button" accessibilityLabel="Take photo and save">
              {busy && <ActivityIndicator color="#000" />}
            </TouchableOpacity>
          </>
        ) : (
          <View style={styles.center}>
            <Text style={styles.msg}>Camera access is needed to photograph your meal.</Text>
            <TouchableOpacity onPress={requestPerm} accessibilityRole="button">
              <Text style={styles.link}>Allow camera</Text>
            </TouchableOpacity>
          </View>
        )}
        <TouchableOpacity style={[styles.round, styles.close]} onPress={onClose} accessibilityRole="button" accessibilityLabel="Close camera">
          <X size={22} color="#fff" />
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, backgroundColor: '#000' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 },
  msg: { color: '#fff', fontSize: 16, textAlign: 'center' },
  link: { color: '#4f9bf0', fontSize: 16, fontWeight: '700' },
  round: { position: 'absolute', top: 44, width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(0,0,0,0.5)' },
  close: { right: 20 },
  shutter: { position: 'absolute', bottom: 56, alignSelf: 'center', width: 78, height: 78, borderRadius: 39, backgroundColor: '#fff', borderWidth: 5, borderColor: 'rgba(255,255,255,0.4)', alignItems: 'center', justifyContent: 'center' },
});
