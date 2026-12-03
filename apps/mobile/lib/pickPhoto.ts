import { Alert } from 'react-native';
import * as ImagePicker from 'expo-image-picker';

/** Asks camera or library, then returns the picked image URI, or null if cancelled or denied. */
export function pickPhoto(title: string): Promise<string | null> {
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ImagePicker.MediaTypeOptions.Images,
    quality: 0.8,
  };
  return new Promise((resolve) => {
    const run = async (camera: boolean) => {
      try {
        if (camera && (await ImagePicker.requestCameraPermissionsAsync()).status !== 'granted') {
          Alert.alert('Camera access is off', 'Allow camera access in Settings, or choose a photo from your library.');
          return resolve(null);
        }
        const result = await (camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync)(options);
        resolve(result.canceled ? null : (result.assets[0]?.uri ?? null));
      } catch {
        Alert.alert('Could not open the photo', 'Please try again.');
        resolve(null);
      }
    };
    // Deferred so the Android dialog is gone before the picker activity opens.
    const later = (camera: boolean) => () => setTimeout(() => run(camera), 300);
    Alert.alert(
      title,
      undefined,
      [
        { text: 'Cancel', style: 'cancel', onPress: () => resolve(null) },
        { text: 'Choose from Library', onPress: later(false) },
        { text: 'Take Photo', onPress: later(true) },
      ],
      { cancelable: true, onDismiss: () => resolve(null) }
    );
  });
}
