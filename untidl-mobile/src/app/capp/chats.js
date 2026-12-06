import { C } from '../../lib/config';
// Clips' "Chats" tab: leaves Clips, back to the rest of ReTidl.
import { useCallback } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { exitClips } from '../../lib/nav';

export default function Leave() {
  useFocusEffect(useCallback(() => { exitClips(); }, []));
  return <View style={{ flex: 1, backgroundColor: C.bg }} />;
}
