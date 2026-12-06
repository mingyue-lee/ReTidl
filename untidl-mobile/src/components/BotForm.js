// A bot's questions (a ticket's reason, an application…), answered in the app, as the web app's pop-up
// (public/js/bots.js openBotForm): the bot, its questions as boxes, Send. The server sends 'bot:form' to the device
// the button or command was used on (lib/data.js S.form); the answers go back with form:submit.
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Alert } from '../lib/alert';
import { Text, TextInput } from './Txt';
import { C } from '../lib/config';
import { S, changed, req, useS, user } from '../lib/data';
import { uname } from '../lib/format';
import { Avatar, Sheet, haptic } from './ui';
import { t } from '../lib/i18n';

export default function BotForm() {
  const s = useS();
  const f = s.form;
  const [values, setValues] = useState({});
  const [busy, setBusy] = useState(false);
  const close = () => { S.form = null; setValues({}); changed(); };
  const send = async () => {
    const list = (f.fields || []).map((_, i) => (values[i] || '').trim());
    if (list.some((v) => !v)) return Alert.alert('ReTidl', t('Answer every question.'));
    setBusy(true);
    const r = await req('form:submit', { channelId: f.channelId, botId: f.botId, formId: f.id, values: list });
    setBusy(false);
    if (r.error) return Alert.alert('ReTidl', t(r.error));
    haptic.success();
    close();
  };
  const bot = f ? user(f.botId) : null;
  return (
    <Sheet visible={!!f} onClose={close} header={f ? (
      <View style={st.head}>
        <Avatar u={bot} size={30} frame={false} />
        <View style={{ flex: 1 }}>
          <Text style={st.title} numberOfLines={2}>{f.title || uname(bot)}</Text>
          {f.title ? <Text style={st.bot} numberOfLines={1}>{uname(bot)}</Text> : null}
        </View>
      </View>
    ) : null}>
      {f ? (
        <View style={{ gap: 12, paddingBottom: 8, paddingHorizontal: 4 }}>
          {(f.fields || []).map((x, i) => (
            <View key={i} style={{ gap: 6 }}>
              <Text style={st.label}>{x.label}</Text>
              <TextInput value={values[i] || ''} onChangeText={(v) => setValues((o) => ({ ...o, [i]: v }))} multiline={!!x.long} maxLength={x.long ? 1000 : 300}
                autoFocus={i === 0} style={[st.input, x.long && { minHeight: 90, textAlignVertical: 'top' }]} placeholderTextColor={C.faint} keyboardAppearance={C.scheme} selectionColor={C.brand} />
            </View>
          ))}
          <Pressable disabled={busy} onPress={send} style={({ pressed }) => [st.send, (busy || pressed) && { opacity: 0.7 }]}>
            <Text style={st.sendText}>{f.submit || t('Send')}</Text>
          </Pressable>
        </View>
      ) : null}
    </Sheet>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingBottom: 10 },
  title: { color: C.strong, fontSize: 17, fontWeight: '800' },
  bot: { color: C.muted, fontSize: 13 },
  label: { color: C.strong, fontSize: 14.5, fontWeight: '700' },
  input: { color: C.strong, fontSize: 16, minHeight: 46, paddingHorizontal: 12, paddingVertical: 10, borderRadius: 12, backgroundColor: C.bg1 },
  send: { height: 48, borderRadius: 14, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  sendText: { color: C.onBrand, fontSize: 16, fontWeight: '800' },
});
