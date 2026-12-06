// Asking for the photo library before opening it (or the camera before taking a photo). The camera needs it; once
// someone has said no, the phone won't ask again, so we offer Settings.
import { Linking } from 'react-native';
import { Alert } from './alert';
import * as ImagePicker from 'expo-image-picker';
import { t } from './i18n';

async function ask(get, request, what) {
  let p = await get();
  if (!p.granted && p.canAskAgain !== false) p = await request();
  if (p.granted) return true;
  Alert.alert(what, t('Allow it in Settings to use it in ReTidl.'), [
    { text: t('Cancel'), style: 'cancel' },
    { text: t('Settings'), onPress: () => Linking.openSettings() },
  ]);
  return false;
}

/**
 * Asks for the photo library once, but never stands in the way: the phone's own photo picker works without it (only
 * the photos picked are given), so with "limited" or even "no" access the library still opens. Always true.
 */
export async function askPhotos() {
  try {
    const p = await ImagePicker.getMediaLibraryPermissionsAsync();
    if (!p.granted && p.canAskAgain !== false) await ImagePicker.requestMediaLibraryPermissionsAsync();
  } catch { /* the picker works without it */ }
  return true;
}
/** true once ReTidl may use the camera */
export const askCamera = () => ask(ImagePicker.getCameraPermissionsAsync, ImagePicker.requestCameraPermissionsAsync, t('ReTidl needs access to your camera'));
