// The admin test, native (the website's public/js/admintest.js startAdminTest; server/admintest.js): an admin who
// hasn't passed takes it here. It opens by itself at login, and the moment the founder lets them try again
// (app/_layout.js, on 'adminTest'). The intro (read the Terms first), one question at a time with the made-up message
// or profile and its answers (after answering: why each is right or wrong), then the result.
import { useEffect, useState } from 'react';
import { ActivityIndicator, Linking, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { req } from '../lib/data';
import { C, SERVER } from '../lib/config';
import { t } from '../lib/i18n';
import { Icon, haptic } from '../components/ui';
import { Text } from '../components/Txt';
import { Subject } from '../components/AdminBits';

export default function AdminTest() {
  const insets = useSafeAreaInsets();
  const [r, setR] = useState(null);
  const [i, setI] = useState(-1); // -1: the intro; qs.length: the result
  const [done, setDone] = useState(() => new Set());
  const [answer, setAnswer] = useState(null); // { picked, correct, whys, ok }
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    req('admintest:get').then((x) => {
      if (x.error || !x.pending) { router.back(); return; }
      setR(x);
      setDone(new Set(x.answered || []));
    });
  }, []);
  const close = () => { if (router.canGoBack()) router.back(); };
  if (!r) return <View style={[st.wrap, { alignItems: 'center', justifyContent: 'center' }]}><ActivityIndicator color={C.muted} /></View>;
  const qs = r.questions;
  const nextOpen = (from, seen) => { let k = from; while (k < qs.length && seen.has(qs[k].id)) k++; return k; };
  const finish = async () => {
    setI(qs.length);
    const f = await req('admintest:finish');
    setResult(f);
    (f.passed ? haptic.success : haptic.medium)();
  };
  const start = () => { haptic.light(); const k = nextOpen(0, done); if (k >= qs.length) return finish(); setAnswer(null); setI(k); };
  const pick = async (o) => {
    if (answer || busy) return;
    setBusy(true);
    const a = await req('admintest:answer', { questionId: qs[i].id, optionId: o.id });
    setBusy(false);
    if (a.error) return;
    (a.ok ? haptic.success : haptic.medium)();
    setAnswer({ picked: o.id, ...a });
  };
  const next = () => {
    const seen = new Set(done); seen.add(qs[i].id); setDone(seen);
    const k = nextOpen(i + 1, seen);
    setAnswer(null);
    if (k >= qs.length) finish(); else setI(k);
  };

  let body;
  if (i < 0) {
    body = (
      <View style={{ gap: 14 }}>
        <View style={st.ic}><Icon name="verified-user" size={42} color={C.brand} /></View>
        <Text style={st.h}>{t('Admin test')}</Text>
        <Text style={st.p}>{t('Before you use your admin tools, answer {n} questions about what to do in real situations. You need {pct}% right to keep admin.', { n: qs.length, pct: r.pass })}</Text>
        <View style={st.warn}>
          <Icon name="warning" size={20} color="#ff9f0a" />
          <View style={{ flex: 1, gap: 6 }}>
            <Text style={st.b}>{t('Read the Terms first.')}</Text>
            <Text style={st.p}>{t('Before you start, read the rules in the {terms} carefully: the questions are about them.', { terms: t('Terms') })}</Text>
            <Pressable onPress={() => Linking.openURL(`${SERVER}/terms#rules`)}><Text style={st.link}>{t('Terms')}</Text></Pressable>
            <Text style={st.b}>{r.retryHours ? t('One try every 24 hours.') : t('You can take this test only once.')}</Text>
            <Text style={st.p}>{r.retryHours
              ? t('Once you answer the first question you can’t start over, and closing it doesn’t reset it: you go on from where you stopped. If you score below {pct}%, your admin permissions are removed; you can try again 24 hours later, with different questions.', { pct: r.pass })
              : t('Once you answer the first question you can’t start over, and closing it doesn’t reset it: you go on from where you stopped. If you score below {pct}%, you can’t take it again.', { pct: r.pass })}</Text>
          </View>
        </View>
        <Text style={st.small}>{t('Only your first answer to each question counts. After you answer, you see why each choice is right or wrong.')}</Text>
        <Text style={st.small}>{t('Until you pass, your admin tools and your roles in the ReTidl TR server are paused. If you score below {pct}%, your admin permissions are removed.', { pct: r.pass })}</Text>
        <Pressable onPress={start} style={st.btn}><Text style={st.btnText}>{r.started ? t('Go on with the test') : t('I read the Terms, start the test')}</Text></Pressable>
        <Pressable onPress={close} style={st.later}><Text style={st.laterText}>{t('Later')}</Text></Pressable>
      </View>
    );
  } else if (i < qs.length) {
    const q = qs[i];
    body = (
      <View style={{ gap: 14 }}>
        <Text style={st.step}>{t('Question {a} of {b}', { a: i + 1, b: qs.length })}</Text>
        <View style={st.bar}><View style={[st.barIn, { width: `${Math.round((i / qs.length) * 100)}%` }]} /></View>
        <Subject q={q} />
        <Text style={st.q}>{q.prompt}</Text>
        {q.options.map((o) => {
          const right = answer && o.id === answer.correct, mine = answer && o.id === answer.picked;
          return (
            <Pressable key={o.id} disabled={!!answer} onPress={() => pick(o)} style={[st.opt, right && st.right, mine && !right && st.wrong, answer && !right && !mine && { opacity: 0.6 }]}>
              <Text style={st.optText}>{t(o.label)}</Text>
              {answer ? <Text style={st.why}><Text style={st.b}>{right ? t('Right:') : t('Wrong:')}</Text> {answer.whys?.[o.id] || ''}</Text> : null}
            </Pressable>
          );
        })}
        {answer ? <Pressable onPress={next} style={st.btn}><Text style={st.btnText}>{nextOpen(i + 1, new Set([...done, q.id])) < qs.length ? t('Next') : t('See my result')}</Text></Pressable> : null}
      </View>
    );
  } else {
    body = !result ? <ActivityIndicator color={C.muted} style={{ marginTop: 60 }} /> : result.error ? (
      <View style={{ gap: 14 }}><Text style={st.p}>{t(result.error)}</Text><Pressable onPress={close} style={st.btn}><Text style={st.btnText}>{t('Close')}</Text></Pressable></View>
    ) : (
      <View style={{ gap: 14, alignItems: 'center' }}>
        <View style={[st.ic, { backgroundColor: result.passed ? '#30d15822' : '#ff453a22' }]}><Icon name={result.passed ? 'check' : 'close'} size={42} color={result.passed ? '#30d158' : '#ff453a'} /></View>
        <Text style={st.h}>{result.passed ? t('You passed!') : t('Not passed')}</Text>
        <Text style={st.score}>{result.pct}%</Text>
        <Text style={st.p}>{t('{a} of {b} right. You needed {pct}%.', { a: result.score, b: result.total, pct: result.pass })}</Text>
        <Text style={[st.small, { textAlign: 'center' }]}>{result.passed ? t('Your admin tools and your ReTidl TR roles are back.') : result.retryAt ? t('Your admin permissions were removed. You can try again in 24 hours, with different questions.') : t('Your admin permissions were removed. The founder will look at your answers.')}</Text>
        <Pressable onPress={close} style={[st.btn, { alignSelf: 'stretch' }]}><Text style={st.btnText}>{t('Close')}</Text></Pressable>
      </View>
    );
  }
  return (
    <View style={st.wrap}>
      <ScrollView contentContainerStyle={{ padding: 20, paddingTop: insets.top + 16, paddingBottom: insets.bottom + 30 }}>
        {i >= 0 && i < qs.length ? <Pressable onPress={close} hitSlop={12} style={{ alignSelf: 'flex-end' }}><Icon name="close" size={24} color={C.muted} /></Pressable> : null}
        {body}
      </ScrollView>
    </View>
  );
}

const st = StyleSheet.create({
  wrap: { flex: 1, backgroundColor: C.bg },
  ic: { width: 76, height: 76, borderRadius: 38, backgroundColor: C.bg1, alignItems: 'center', justifyContent: 'center', alignSelf: 'center' },
  h: { color: C.strong, fontSize: 26, fontWeight: '800', textAlign: 'center' },
  p: { color: C.text || C.strong, fontSize: 15, lineHeight: 21 },
  b: { color: C.strong, fontWeight: '800' },
  small: { color: C.muted, fontSize: 13, lineHeight: 18 },
  link: { color: C.brand, fontWeight: '700', fontSize: 15 },
  warn: { flexDirection: 'row', gap: 10, backgroundColor: '#ff9f0a1a', borderRadius: 16, padding: 14, borderWidth: 1, borderColor: '#ff9f0a55' },
  btn: { height: 52, borderRadius: 16, backgroundColor: C.brand, alignItems: 'center', justifyContent: 'center', marginTop: 6 },
  btnText: { color: C.onBrand, fontWeight: '800', fontSize: 16 },
  later: { alignItems: 'center', padding: 10 },
  laterText: { color: C.muted, fontWeight: '700' },
  step: { color: C.muted, fontWeight: '700', fontSize: 13 },
  bar: { height: 5, borderRadius: 3, backgroundColor: C.bg2, overflow: 'hidden' },
  barIn: { height: 5, backgroundColor: C.brand },
  q: { color: C.strong, fontSize: 18, fontWeight: '800' },
  opt: { backgroundColor: C.bg1, borderRadius: 14, padding: 14, gap: 6, borderWidth: 1.5, borderColor: 'transparent' },
  right: { borderColor: '#30d158', backgroundColor: '#30d15818' },
  wrong: { borderColor: '#ff453a', backgroundColor: '#ff453a18' },
  optText: { color: C.strong, fontSize: 15.5, fontWeight: '700' },
  why: { color: C.muted, fontSize: 13.5, lineHeight: 18 },
  score: { color: C.strong, fontSize: 48, fontWeight: '900' },
});
