// A name as its owner styled it (Tide: server/subs.js nameStyle): its two colours as a gradient over the letters
// (a gradient over text needs a native module, so each letter gets its own colour), its font, and how it moves. `big`
// (a profile): it really moves; in lists and chats it stays still, so a long chat doesn't run a timer per name.
// Marks: the blue check and the supporter's mark after a name.
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { Text } from './Txt';
import { uname } from '../lib/format';
import { Icon } from './ui';

const ios = Platform.OS === 'ios';
const FONTS = {
  serif: { fontFamily: ios ? 'Georgia' : 'serif' },
  mono: { fontFamily: ios ? 'Menlo' : 'monospace' },
  script: { fontFamily: ios ? 'SnellRoundhand-Bold' : 'cursive' },
  bolditalic: { fontWeight: '800', fontStyle: 'italic' },
  wide: { letterSpacing: 2 },
  caps: { textTransform: 'uppercase', letterSpacing: 1 },
  rounded: { fontFamily: ios ? 'ArialRoundedMTBold' : 'sans-serif-medium' },
  heavy: { fontWeight: '900' },
  elegant: { fontFamily: ios ? 'Didot' : 'serif', fontStyle: 'italic' },
  thin: { fontWeight: '200' },
  retro: { fontFamily: ios ? 'Courier-Bold' : 'monospace', fontWeight: '700' },
  outline: { fontWeight: '800', textShadowColor: 'rgba(255,255,255,0.55)', textShadowRadius: 2 },
};
const SUP = { sup1: ['favorite', '#cd7f32'], sup2: ['favorite', '#c0c7d1'], sup3: ['workspace-premium', '#ffd24a'] };

const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, p) => { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * p)).join(',')})`; };

export function Name({ u, style, numberOfLines, color, big }) {
  const n = u?.nameStyle;
  const anim = n?.anim;
  const [tick, setTick] = useState(0);
  const moves = !!big && !!anim && anim !== 'glow' && anim !== 'neon';
  useEffect(() => {
    if (!moves) return;
    const tm = setInterval(() => setTick((x) => x + 1), 90);
    return () => clearInterval(tm);
  }, [moves]);
  const name = uname(u);
  if (!n) return <Text style={[style, color && { color }]} numberOfLines={numberOfLines}>{name}</Text>;
  const letters = [...name];
  const c = n.colors;
  const paint = (i) => {
    const p = letters.length > 1 ? i / (letters.length - 1) : 0;
    if (anim === 'rainbow') return `hsl(${Math.round(p * 300 + tick * 8) % 360}, 90%, 68%)`;
    if (anim === 'shimmer' && moves && Math.abs(i - (tick % (letters.length + 8))) < 2) return '#fff';
    return c ? mix(c[0], c[1], p) : undefined;
  };
  const glow = anim === 'glow' || anim === 'neon' ? { textShadowColor: c?.[0] || '#fff', textShadowRadius: anim === 'neon' ? 14 : 9 } : null;
  const look = [style, color && { color }, FONTS[n.font], glow, moves && anim === 'pulse' && { opacity: 0.75 + 0.25 * Math.sin(tick / 4) }];
  if (moves && anim === 'wave') {
    return (
      <View style={{ flexDirection: 'row', flexShrink: 1 }}>
        {letters.map((ch, i) => <Text key={i} style={[look, { color: paint(i) || color, transform: [{ translateY: Math.sin(tick / 3 + i / 1.5) * 2.5 }] }]}>{ch}</Text>)}
      </View>
    );
  }
  if (!c && anim !== 'rainbow' && anim !== 'shimmer') return <Text style={look} numberOfLines={numberOfLines}>{name}</Text>;
  // (each letter in its colour, with the name's own font: on Android a letter without one got the app's default font
  // (components/Txt.js gives Inter to any text without a font), so Tide name fonts didn't show on coloured names)
  const flat = StyleSheet.flatten(look) || {};
  const font = { fontFamily: flat.fontFamily, fontWeight: flat.fontWeight, fontStyle: flat.fontStyle, fontSize: flat.fontSize, letterSpacing: flat.letterSpacing, textTransform: flat.textTransform };
  for (const k of Object.keys(font)) if (font[k] === undefined) delete font[k];
  return <Text style={look} numberOfLines={numberOfLines}>{letters.map((ch, i) => <Text key={i} style={[font, { color: paint(i) }]}>{ch}</Text>)}</Text>;
}

/** the blue check, then the supporter's mark */
export function Marks({ u, size = 18 }) {
  const sup = SUP[(u?.badges || []).find((b) => SUP[b])];
  return (
    <>
      {u?.badges?.includes('verified') ? <Icon name="verified" size={size} color="#20d5ec" /> : null}
      {u?.badges?.includes('mod') ? <Icon name="shield" size={size} color="#8b5cf6" /> : null}
      {sup ? <Icon name={sup[0]} size={size} color={sup[1]} /> : null}
    </>
  );
}
