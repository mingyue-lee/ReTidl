// Art (server/art.js) on the phone: picking and sending a photo of art, and what a commission's status is called.
import * as ImagePicker from 'expo-image-picker';
import { req } from './data';
import { askPhotos } from './photos';

export const STATUS = { paid: ['Being made', '#2aa7e8'], delivered: ['Delivered', '#3ba55c'], done: ['Done', '#3ba55c'], disputed: ['Reported: ReTidl is looking', '#ed4245'], refunded: ['Refunded', '#8e9297'], cancelled: ['Cancelled', '#8e9297'] };

/** a picture from the gallery: { uri, data } (data: what clips:photo takes), or null */
export async function pickArt() {
  if (!(await askPhotos())) return null;
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.85, base64: true, exif: false });
  if (r.canceled || !r.assets?.[0]?.base64) return null;
  const a = r.assets[0];
  const mime = a.mimeType && /png|webp/.test(a.mimeType) ? a.mimeType : 'image/jpeg';
  return { uri: a.uri, data: `data:${mime};base64,${a.base64}` };
}
/** sends it: { url } or { error } */
export const sendArt = (p) => req('clips:photo', { image: p.data });
