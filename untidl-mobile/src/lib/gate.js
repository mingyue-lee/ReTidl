// What needs a tier or a boost level opens the page to get it, instead of a small alert. Every screen shows the server's
// errors with Alert.alert('ReTidl', …), so it is caught there (the same words as public/js/util.js).
import { Alert } from './alert';
import { router } from 'expo-router';
import { S } from './data';
import { t } from './i18n';

const NEEDS_TIER = [
  'Custom frames come with Tide Pro.', 'This frame comes with Tide Plus and Tide Pro.', 'This frame comes with Tide Basic, Tide Plus and Tide Pro.', 'This frame comes with Tide Pro.',
  'Profile slots 6-10 come with Tide.', 'The Bot Builder is for Tide Pro supporters.', 'Your tier does not include this.', 'Boosts come with Tide Basic, Tide Plus and Tide Pro, or can be bought on their own.',
  'Server profiles are for Tide Plus and Tide Pro supporters (or everyone in a boost level 3 server).', "A server's sounds work in its own voice channels. With Tide Pro they work anywhere.",
];
const NEEDS_BOOST = [
  'The server pet comes with boost level 1.', 'Server clips come with boost level 1.', 'Role icons come with boost level 2.', 'A custom invite link comes with boost level 2.',
  'Stage channels come with boost level 2.', 'Voice channel limits come with boost level 2.', 'OmTidl rooms come with boost level 2, for the members of that server.',
];
const OWN_LIMIT = /^(You can have up to \d+ (stickers|sounds)\.|En fazla \d+ (çıkartman|sesin) olabilir\.)$/;
const isOneOf = (list, msg) => list.some((x) => x === msg || t(x) === msg);

function openWhatItNeeds(msg) {
  if (isOneOf(NEEDS_BOOST, msg)) {
    const sid = S.channels[S.viewing]?.serverId;
    if (!sid) return false;
    router.push({ pathname: '/boost', params: { sid } });
    return true;
  }
  if (!isOneOf(NEEDS_TIER, msg) && !(OWN_LIMIT.test(msg) && (S.me?.sub?.tier || 0) < 3)) return false;
  router.navigate('/support');
  return true;
}

const alert = Alert.alert;
Alert.alert = (title, msg, ...rest) => {
  if (title === 'ReTidl' && typeof msg === 'string' && !rest.length && openWhatItNeeds(msg)) return;
  alert(title, msg, ...rest);
};
