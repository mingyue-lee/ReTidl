// The card under a link in a message (the site, its title and description, a picture), as on the web
// (public/js/linkpreview.js). The server reads the page (server/linkpreview.js); pictures come through it too.
import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import { Image } from 'expo-image';
import { Text } from './Txt';
import { Icon } from './ui';
import { C, url as abs } from '../lib/config';
import { req } from '../lib/data';

const cache = new Map(); // url -> card | { none }
const SKIP = /(^|\.)(untidl\.com|klipy\.com|tenor\.com|giphy\.com)$/i;
const IMG = /\.(png|jpe?g|gif|webp|avif)(\?\S*)?$/i;

/** the first link of a text that gets a card (not a picture, a GIF or ReTidl's own: those have their own) */
export function previewLink(text) {
  for (const m of String(text || '').matchAll(/https?:\/\/[^\s<>"]+/g)) {
    const u0 = m[0].replace(/[).,!?:;'"]+$/, '');
    let u;
    try { u = new URL(u0); } catch { continue; }
    if (SKIP.test(u.hostname) || IMG.test(u.pathname) || String(text)[m.index - 1] === '<') continue;
    return u0;
  }
  return null;
}

export default function LinkCard({ url, width = 260 }) {
  const [c, setC] = useState(() => cache.get(url) || null);
  useEffect(() => {
    if (cache.has(url)) return;
    let live = true;
    req('link:preview', { url }).then((r) => {
      const v = r.error ? { none: true } : r;
      if (!r.later) cache.set(url, v);
      if (live) setC(v);
    });
    return () => { live = false; };
  }, [url]);
  if (!c || c.none) return null;
  const big = c.image && ['large', 'video', 'image'].includes(c.kind);
  return (
    <Pressable onPress={() => Linking.openURL(c.url).catch(() => {})} style={({ pressed }) => [st.card, { width, borderLeftColor: c.color || 'rgba(255,255,255,0.18)' }, pressed && { opacity: 0.8 }]}>
      <View style={{ flexDirection: 'row', gap: 10 }}>
        <View style={{ flex: 1, gap: 3 }}>
          <View style={st.siteRow}>
            {c.favicon ? <Image source={{ uri: abs(c.favicon) }} style={st.fav} contentFit="contain" /> : null}
            <Text style={st.site} numberOfLines={1}>{c.site || c.host}</Text>
          </View>
          {c.title ? <Text style={st.title} numberOfLines={2}>{c.title}</Text> : null}
          {c.desc ? <Text style={st.desc} numberOfLines={3}>{c.desc}</Text> : null}
        </View>
        {c.image && !big ? <Image source={{ uri: abs(c.image) }} style={st.thumb} contentFit="cover" /> : null}
      </View>
      {big ? (
        <View style={st.media}>
          <Image source={{ uri: abs(c.image) }} style={StyleSheet.absoluteFill} contentFit="cover" transition={150} />
          {c.kind === 'video' ? <View style={st.play}><Icon name="play-arrow" size={30} color="#fff" /></View> : null}
        </View>
      ) : null}
    </Pressable>
  );
}

const st = StyleSheet.create({
  card: { marginTop: 6, padding: 10, borderRadius: 10, backgroundColor: 'rgba(255,255,255,0.06)', borderLeftWidth: 3, gap: 8 },
  siteRow: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  fav: { width: 14, height: 14, borderRadius: 3 },
  site: { color: C.muted, fontSize: 12, fontWeight: '600', flexShrink: 1 },
  title: { color: '#5aa2ff', fontSize: 14.5, fontWeight: '700', lineHeight: 19 },
  desc: { color: C.text, fontSize: 13, lineHeight: 17, opacity: 0.85 },
  thumb: { width: 56, height: 56, borderRadius: 8 },
  media: { width: '100%', aspectRatio: 16 / 9, borderRadius: 8, overflow: 'hidden', backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' },
  play: { width: 54, height: 54, borderRadius: 27, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center' },
});
