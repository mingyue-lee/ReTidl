// Sosyal: opens ReTidl Sosyal, its own app inside the app (app/capp), over everything; its "Chats" tab comes back.
import { useCallback } from 'react';
import { View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';

export default function Social() {
  useFocusEffect(useCallback(() => { router.push('/capp'); }, []));
  return <View style={{ flex: 1, backgroundColor: '#000' }} />;
}
