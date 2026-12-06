// Asking for the camera and microphone (going live, joining a live with your camera). If they were turned off for
// ReTidl before, the phone won't ask again: then Settings is offered.
import { Linking } from 'react-native';
import { Alert } from './alert';
import { Camera } from 'expo-camera';
import { t } from './i18n';

/** the microphone (a call), or the camera too (`camera`: a video call): asked first, as the app's own calls need it
 * (Android won't open them otherwise); off before: Settings is offered */
export async function askCall(camera = false) {
  try {
    const mic = await Camera.requestMicrophonePermissionsAsync();
    const cam = camera ? await Camera.requestCameraPermissionsAsync() : { granted: true };
    if (mic.granted && cam.granted) return true;
    Alert.alert(t(camera ? 'Camera and microphone' : 'Microphone'), t(camera ? 'ReTidl needs your camera and microphone for video calls. Turn them on in Settings.' : 'ReTidl needs your microphone for calls. Turn it on in Settings.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Open Settings'), onPress: () => Linking.openSettings().catch(() => {}) },
    ]);
    return false;
  } catch {
    return true;
  }
}

export async function askMedia() {
  try {
    const cam = await Camera.requestCameraPermissionsAsync();
    const mic = await Camera.requestMicrophonePermissionsAsync();
    if (cam.granted && mic.granted) return true;
    Alert.alert(t('Camera and microphone'), t('ReTidl needs your camera and microphone for lives. Turn them on in Settings.'), [
      { text: t('Cancel'), style: 'cancel' },
      { text: t('Open Settings'), onPress: () => Linking.openSettings().catch(() => {}) },
    ]);
    return false;
  } catch {
    return true; // (no way to ask here: the camera itself will say)
  }
}
