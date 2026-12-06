// The menu behind Sen's gear on iPhone (app/menu.js): a real SwiftUI list (grouped, like the Settings app), through
// Expo UI. Android: the RN list.
import { View } from 'react-native';
import { Alert } from '../../lib/alert';
import { router } from 'expo-router';
import { Host, Form, Section, Button, HStack, VStack, Text, Image, Spacer, RNHostView } from '@expo/ui/swift-ui';
import { font, foregroundStyle, scrollContentBackground, background, padding, clipShape } from '@expo/ui/swift-ui/modifiers';
import { C, VERSION } from '../../lib/config';
import { logout, askNonUnified, useS } from '../../lib/data';
import { statusColor, statusLine, uname } from '../../lib/format';
import { sendWeb } from '../../lib/web';
import { openPage, chooseLook } from '../../lib/nav';
import { Avatar, haptic } from '../ui';
import { t } from '../../lib/i18n';

// [SF Symbol, label, what it opens, the tile's colour] (white symbols on coloured tiles, as in Settings)
const GROUPS = [
  [['sparkles', 'UnTidl Wrapped 2026', '/wrapped', '#ff2d92']],
  [['pencil', 'Edit Profile', 'profile-edit', '#8b5cf6'], ['person.2.fill', 'Friends', 'friends', '#34c759'], ['gearshape.fill', 'Settings', 'settings', '#8e8e93'], ['laptopcomputer.and.iphone', 'Linked Devices', '/devices', '#34c759']],
  [['bag.fill', 'Store', '/store', '#ff9f0a'], ['heart.fill', 'Tide', '/tide', '#ff2d55'], ['water.waves', 'Dalga', '/dalga', '#32ade6'], ['music.note', 'Sounds', 'sounds', '#ff375f'], ['gift.fill', 'Awards', 'awards', '#ff9500'], ['trophy.fill', 'Competitions', 'contests', '#ffcc00'], ['megaphone.fill', 'Announcements', 'news', '#007aff']],
  [['book.fill', 'Tutorials', 'tutorials', '#30b0c7'], ['person.badge.plus', 'Invite Friends', 'invites', '#8b5cf6'], ['questionmark.circle.fill', 'Help', 'help', '#5856d6'], ['ticket.fill', 'Reports & Tickets', 'tickets', '#ff9500']],
];

function Row({ icon, label, color, onPress }) {
  return (
    <Button onPress={() => { haptic.light(); onPress(); }}>
      <HStack spacing={14}>
        <Image systemName={icon} size={15} color="#ffffff" modifiers={[padding({ horizontal: 7, vertical: 7 }), background(color), clipShape('roundedRectangle', 7)]} />
        <Text modifiers={[foregroundStyle(C.strong)]}>{label}</Text>
        <Spacer />
        <Image systemName="chevron.right" size={13} color={C.faint} />
      </HStack>
    </Button>
  );
}

export default function You({ me }) {
  const s = useS(); // (NonUnified UI's row shows on / off)
  const st = me.status === 'invisible' ? 'offline' : me.status;
  const out = () => Alert.alert(t('Log Out'), t('Log out of UnTidl?'), [{ text: t('Cancel'), style: 'cancel' }, { text: t('Log Out'), style: 'destructive', onPress: () => { sendWeb({ type: 'logout' }); logout(); } }]);
  return (
    <Host style={{ flex: 1 }} colorScheme={C.scheme}>
      <Form modifiers={[scrollContentBackground('hidden'), background(C.bg)]}>
        <Section>
          <Button onPress={() => router.push(`/user/${me.id}`)}>
            <HStack spacing={14}>
              <RNHostView matchContents><View style={{ padding: 9 }}><Avatar u={{ ...me, status: st }} size={56} status /></View></RNHostView>
              <VStack alignment="leading" spacing={3}>
                <Text modifiers={[font({ textStyle: 'title3', weight: 'bold' }), foregroundStyle(C.strong)]}>{uname(me)}</Text>
                <Text modifiers={[font({ textStyle: 'subheadline' }), foregroundStyle(C.muted)]}>{`@${me.username}`}</Text>
              </VStack>
              <Spacer />
              <Image systemName="chevron.right" size={13} color={C.faint} />
            </HStack>
          </Button>
          <Button onPress={() => openPage('status')}>
            <HStack spacing={10}>
              <Image systemName="circle.fill" size={11} color={statusColor(st)} />
              <Text modifiers={[foregroundStyle(C.text)]}>{statusLine(me)}</Text>
              <Spacer />
              <Image systemName="chevron.right" size={13} color={C.faint} />
            </HStack>
          </Button>
        </Section>
        <Section>
          <Button onPress={() => { haptic.light(); askNonUnified(!s.nonUnified); }}>
            <HStack spacing={14}>
              <Image systemName="square.grid.2x2.fill" size={15} color="#ffffff" modifiers={[padding({ horizontal: 7, vertical: 7 }), background('#0a84ff'), clipShape('roundedRectangle', 7)]} />
              <VStack alignment="leading" spacing={2}>
                <Text modifiers={[foregroundStyle(C.strong)]}>NonUnified UI</Text>
                <Text modifiers={[font({ size: 12, weight: 'semibold' }), foregroundStyle('#ff9f0a')]}>{t('Not recommended')}</Text>
              </VStack>
              <Spacer />
              <Text modifiers={[foregroundStyle(s.nonUnified ? C.brand : C.faint)]}>{t(s.nonUnified ? 'On' : 'Off')}</Text>
            </HStack>
          </Button>
        </Section>
        {(me.founder || me.staffPerms?.length ? [[['shield.fill', 'Admin Panel', '/admin', '#ff3b30']], ...GROUPS] : GROUPS).map((g, i) => (
          <Section key={i}>
            {g.filter(([, , to]) => to !== '/tide' || me.sub?.visible).map(([icon, label, to, color]) => (
              <Row key={to} icon={icon} label={t(label)} color={color} onPress={() => (to.startsWith('/') ? router.push(to) : openPage(to))} />
            ))}
          </Section>
        ))}
        <Section>
          <Row icon="paintpalette.fill" label={t('App look')} color="#5856d6" onPress={chooseLook} />
        </Section>
        <Section footer={<Text modifiers={[foregroundStyle(C.faint)]}>{`UnTidl ${VERSION}`}</Text>}>
          <Button role="destructive" label={t('Log Out')} onPress={out} />
        </Section>
      </Form>
    </Host>
  );
}
