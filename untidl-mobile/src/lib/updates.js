// App updates (EAS Update): looked for when the app opens, and with Menu → Check for updates. One that arrives while
// the logo still shows is used at once; one that arrives later asks to restart (it would otherwise wait for the next
// time the app is opened from scratch, which can be days on a phone that keeps apps open).
import * as Updates from 'expo-updates';
import { Alert } from './alert';
import { t } from './i18n';

let asked = false;
/** quiet: no "you're up to date"; onSplash(): whether the logo still shows (then it restarts without asking) */
export async function checkForUpdate({ quiet = false, onSplash } = {}) {
  if (__DEV__ || !Updates.isEnabled) { if (!quiet) Alert.alert(t('Updates'), t('Updates only work in the store version of the app.')); return; }
  try {
    const u = await Updates.checkForUpdateAsync();
    if (!u.isAvailable) { if (!quiet) Alert.alert(t('You have the latest version'), t('There is no update right now.')); return; }
    const r = await Updates.fetchUpdateAsync();
    if (!r?.isNew) return;
    if (onSplash?.()) return Updates.reloadAsync();
    if (asked && quiet) return;
    asked = true;
    Alert.alert(t('An update is ready'), t('Restart ReTidl to use the new version.'), [
      { text: t('Later'), style: 'cancel' },
      { text: t('Restart'), onPress: () => Updates.reloadAsync().catch(() => {}) },
    ]);
  } catch {
    if (!quiet) Alert.alert(t('Updates'), t('Could not check for updates. Try again in a moment.'));
  }
}
