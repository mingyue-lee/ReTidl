// Bildirimler on iPhone: a SwiftUI list with the system's pull to refresh. Each row: who (picture with a small icon
// of what happened), what, when, and the clip's picture if it was about a clip. Android: the RN list.
import { Host, List, Button, HStack, VStack, Text, Spacer, Image, RNHostView, ContentUnavailableView } from '@expo/ui/swift-ui';
import { font, foregroundStyle, background, listStyle, scrollContentBackground, listRowBackground, refreshable, lineLimit } from '@expo/ui/swift-ui/modifiers';
import { View } from 'react-native';
import { Image as RNImage } from 'expo-image';
import { C, url } from '../../lib/config';
import { listTime, uname } from '../../lib/format';
import { Avatar, Icon } from '../ui';
import { t } from '../../lib/i18n';

export default function NotifList({ list, kinds, onOpen, onRefresh }) {
  return (
    <Host style={{ flex: 1 }} colorScheme={C.scheme}>
      <List modifiers={[listStyle('plain'), scrollContentBackground('hidden'), background(C.bg), refreshable(onRefresh)]}>
        {list && !list.length ? <ContentUnavailableView title={t('Nothing here yet')} systemImage="bell" /> : null}
        {(list || []).map((n) => {
          const [ic, color, what] = kinds[n.kind] || ['notifications', C.muted, n.text || ''];
          const who = n.users.length ? `${uname(n.users[0])}${n.users.length > 1 ? ' ' + t('and {n} others', { n: n.users.length - 1 }) : ''}` : '';
          return (
            <Button key={n.id} onPress={() => onOpen(n)} modifiers={[listRowBackground(n.unread ? 'rgba(139,92,246,0.10)' : C.bg)]}>
              <HStack spacing={12}>
                <RNHostView matchContents>
                  <View style={{ width: 48, height: 48 }}>
                    {n.users[0] ? <Avatar u={n.users[0]} size={46} /> : <View style={{ width: 46, height: 46, borderRadius: 23, backgroundColor: color, alignItems: 'center', justifyContent: 'center' }}><Icon name={ic} size={22} color="#fff" /></View>}
                    {n.users[0] ? <View style={{ position: 'absolute', right: 0, bottom: 0, width: 20, height: 20, borderRadius: 10, backgroundColor: color, alignItems: 'center', justifyContent: 'center', borderWidth: 2, borderColor: C.bg }}><Icon name={ic} size={11} color="#fff" /></View> : null}
                  </View>
                </RNHostView>
                <VStack alignment="leading" spacing={2}>
                  <Text markdownEnabled modifiers={[font({ textStyle: "subheadline" }), foregroundStyle(C.text), lineLimit(3)]}>{`${who ? `**${who}** ` : ''}${t(what)}${n.text && kinds[n.kind] ? `: ${n.text}` : ''}`}</Text>
                  <Text modifiers={[font({ textStyle: 'caption' }), foregroundStyle(C.faint)]}>{listTime(n.at)}</Text>
                </VStack>
                <Spacer />
                {n.clip?.thumb ? <RNHostView matchContents><RNImage source={{ uri: url(n.clip.thumb) }} style={{ width: 42, height: 56, borderRadius: 6 }} contentFit="cover" /></RNHostView> : n.unread ? <Image systemName="circle.fill" size={9} color={C.brand} /> : null}
              </HStack>
            </Button>
          );
        })}
      </List>
    </Host>
  );
}
