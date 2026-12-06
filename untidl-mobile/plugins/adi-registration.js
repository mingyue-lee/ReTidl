// Google Play's package ownership check (Play Console → "APK imzalayıp yükleyin"): the APK must carry this snippet
// in assets/adi-registration.properties, signed with the app's key. The android folder is made at build time, so the
// file is written into it here. The snippet is not secret: it only ties com.untidl.app to the ReTidl developer account.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const SNIPPET = process.env.ADI_SNIPPET || 'YOUR_PLAY_CONSOLE_SNIPPET'; // (your own, from the Play Console)

module.exports = function withAdiRegistration(config) {
  return withDangerousMod(config, ['android', async (c) => {
    const dir = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'assets');
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(path.join(dir, 'adi-registration.properties'), SNIPPET + '\n');
    return c;
  }]);
};
