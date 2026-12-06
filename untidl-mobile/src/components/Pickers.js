// The chat's GIF and sticker pickers: sheets from the bottom with a search box and a grid.
import { useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { Alert } from '../lib/alert';
import * as ImagePicker from 'expo-image-picker';
import { askPhotos } from '../lib/photos';
import { Text, TextInput } from './Txt';
import { Image } from 'expo-image';
import { C, url } from '../lib/config';
import { S, changed, req } from '../lib/data';
import { Icon, Sheet, haptic } from './ui';
import { t } from '../lib/i18n';

function SearchBox({ value, onChange, placeholder }) {
  return (
    <View style={st.search}>
      <Icon name="search" size={20} color={C.muted} />
      <TextInput value={value} onChangeText={onChange} placeholder={placeholder} placeholderTextColor={C.faint} style={st.searchInput} keyboardAppearance={C.scheme} selectionColor={C.brand} autoCorrect={false} returnKeyType="search" />
      {value ? <Pressable hitSlop={8} onPress={() => onChange('')}><Icon name="cancel" size={18} color={C.faint} /></Pressable> : null}
    </View>
  );
}

/** GIFs from KLIPY (through the server: gifs:trending / gifs:search), two columns; tapping one sends it */
export function GifSheet({ visible, onClose, onPick, inline = false }) {
  const { width } = useWindowDimensions();
  const [q, setQ] = useState('');
  const [list, setList] = useState([]);
  const [loading, setLoading] = useState(false);
  const page = useRef(1), more = useRef(true), seq = useRef(0);
  const load = async (fresh) => {
    if (!fresh && (!more.current || loading)) return;
    const n = ++seq.current;
    if (fresh) { page.current = 1; more.current = true; }
    setLoading(true);
    const r = await req(q.trim() ? 'gifs:search' : 'gifs:trending', { q: q.trim(), page: page.current });
    if (n !== seq.current) return;
    setLoading(false);
    if (r.error) return;
    more.current = r.hasNext;
    page.current += 1;
    setList((l) => (fresh ? r.gifs : [...l, ...r.gifs.filter((g) => !l.some((x) => x.id === g.id))]));
  };
  useEffect(() => { if (!visible) return; const tm = setTimeout(() => load(true), q ? 350 : 0); return () => clearTimeout(tm); }, [q, visible]);
  const w = (width - 20 - 8) / 2;
  return (
    <Sheet inline={inline} visible={visible} onClose={onClose} tall header={<SearchBox value={q} onChange={setQ} placeholder={t('Search GIFs')} />}>
      <FlatList
        data={list}
        numColumns={2}
        keyExtractor={(g) => g.id}
        columnWrapperStyle={{ gap: 8 }}
        contentContainerStyle={{ gap: 8, paddingBottom: 20 }}
        keyboardShouldPersistTaps="handled"
        onEndReached={() => load(false)}
        onEndReachedThreshold={0.6}
        renderItem={({ item: g }) => (
          <Pressable onPress={() => { haptic.light(); onClose(); onPick({ url: g.url, w: g.w, h: g.h, title: g.title }); }}>
            <Image source={{ uri: g.thumb }} style={{ width: w, height: Math.max(70, Math.min(220, w * ((g.th || g.h) / (g.tw || g.w || 1)))), borderRadius: 10, backgroundColor: C.bg1 }} contentFit="cover" autoplay />
          </Pressable>
        )}
        ListFooterComponent={loading ? <ActivityIndicator color={C.muted} style={{ marginVertical: 16 }} /> : null}
      />
      <Text style={st.powered}>KLIPY</Text>
    </Sheet>
  );
}

/**
 * Stickers: your own, ReTidl's pack and your servers' packs, as rounded tiles; a bar of the packs at the bottom
 * jumps to one (its first sticker is its picture); the search finds them by name. Tapping one sends it.
 */
/** a picture or GIF from the phone as one of your stickers */
async function addSticker() {
  await askPhotos();
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], base64: true, quality: 1 });
  const a = r.assets?.[0];
  if (r.canceled || !a?.base64) return;
  const mime = /gif|png|webp/.test(a.mimeType || '') ? a.mimeType : 'image/jpeg';
  const x = await req('sticker:add', { name: 'sticker', image: `data:${mime};base64,${a.base64}` });
  if (x.error) return Alert.alert('ReTidl', t(x.error));
  haptic.success();
  S.me.stickers = x.stickers; // eslint-disable-line react-hooks/immutability -- (when picked)
  changed();
}

/** panel: drawn in place of the keyboard under the message bar (`height`: the keyboard's), not as a sheet; a sticker
 * sent keeps it open, for another */
export function StickerSheet({ visible, onClose, onPick, officialStickers, inline, panel, height = 300 }) {
  const { width } = useWindowDimensions();
  const [q, setQ] = useState('');
  const list = useRef(null);
  const [at, setAt] = useState(0);
  const packs = useMemo(() => {
    const servers = Object.values(S.servers).filter((x) => x.stickers?.length);
    return [
      { id: 'mine', name: t('My stickers'), list: S.me?.stickers || [] },
      { id: 'untidl', name: 'ReTidl', list: officialStickers || [] },
      ...servers.map((x) => ({ id: x.id, name: x.name, list: x.stickers })),
    ].filter((p) => p.list.length);
  }, [visible]);
  const k = q.trim().toLocaleLowerCase('tr').replace(/^:|:$/g, '');
  const rows = k ? [{ id: 'hits', name: '', list: packs.flatMap((p) => p.list).filter((x, i, a) => (x.name || '').toLocaleLowerCase('tr').includes(k) && a.findIndex((y) => y.url === x.url) === i) }] : packs;
  const size = (width - 20 - 3 * 10) / 4;
  return (
    <Wrap panel={panel} height={height} inline={inline} visible={visible} onClose={onClose} header={<SearchBox value={q} onChange={setQ} placeholder={t('Find stickers')} />}>
      <View style={{ flex: 1 }}>
        <Pressable onPress={addSticker} style={({ pressed }) => [st.addRow, pressed && { opacity: 0.7 }]}>
          <Icon name="add-circle-outline" size={20} color={C.strong} />
          <Text style={st.addText}>{t('Add a picture or GIF')}</Text>
        </Pressable>
        <FlatList
          ref={list}
          data={rows}
          keyExtractor={(p) => p.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingBottom: 20 }}
          onScrollToIndexFailed={() => {}}
          renderItem={({ item: p }) => (
            <View style={{ marginBottom: 16 }}>
              {p.name ? <Text style={st.pack}>{p.name}</Text> : null}
              <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 10 }}>
                {p.list.map((x) => (
                  <Pressable key={x.url} onPress={() => { haptic.light(); if (!panel) onClose(); onPick({ url: x.url }); }} style={({ pressed }) => [st.tile, { width: size, height: size }, pressed && { transform: [{ scale: 0.9 }], backgroundColor: C.bg2 }]}>
                    <Image source={{ uri: url(x.url) }} style={{ flex: 1, borderRadius: 10 }} contentFit="contain" transition={120} />
                  </Pressable>
                ))}
              </View>
            </View>
          )}
          ListEmptyComponent={<Text style={st.empty}>{t('No stickers yet.')}</Text>}
        />
        {!k && packs.length > 1 ? (
          <View style={st.packs}>
            {packs.map((p, i) => (
              <Pressable key={p.id} onPress={() => { haptic.select(); setAt(i); list.current?.scrollToIndex({ index: i, animated: true }); }} style={[st.packBtn, at === i && st.packOn]}>
                <Image source={{ uri: url(p.list[0].url) }} style={{ width: 28, height: 28, borderRadius: 6 }} contentFit="contain" />
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>
    </Wrap>
  );
}
/** the sticker picker's frame: a sheet, or (panel) a box the keyboard's size under the message bar */
function Wrap({ panel, height, inline, visible, onClose, header, children }) {
  if (!panel) return <Sheet inline={inline} visible={visible} onClose={onClose} tall header={header}>{children}</Sheet>;
  if (!visible) return null;
  return <View style={[st.panel, { height }]}><View style={{ paddingTop: 8 }}>{header}</View><View style={{ flex: 1, paddingHorizontal: 10 }}>{children}</View></View>;
}

const st = StyleSheet.create({
  panel: { backgroundColor: C.bg1, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  addRow: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 42, paddingHorizontal: 12, marginBottom: 8, borderRadius: 12, backgroundColor: C.bg1 },
  addText: { color: C.strong, fontSize: 15, fontWeight: '600' },
  search: { flexDirection: 'row', alignItems: 'center', gap: 8, height: 40, borderRadius: 12, backgroundColor: C.bg1, paddingHorizontal: 12, marginBottom: 10 },
  searchInput: { flex: 1, color: C.strong, fontSize: 16 },
  pack: { color: C.muted, fontSize: 12.5, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.3, marginBottom: 8, marginLeft: 4 },
  tile: { borderRadius: 16, padding: 8, backgroundColor: C.bg1 },
  packs: { flexDirection: 'row', gap: 6, paddingTop: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: C.line },
  packBtn: { width: 42, height: 42, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  packOn: { backgroundColor: 'rgba(255,255,255,0.1)' },
  empty: { color: C.muted, textAlign: 'center', marginTop: 40 },
  powered: { color: C.faint, fontSize: 11, textAlign: 'center', marginTop: 4 },
});
