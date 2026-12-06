# ReTidl Mobile App

The iPhone and Android app, made with [Expo](https://expo.dev) (React Native + Expo Router). It has its own native
screens (`src/app/`, `src/components/`) and keeps the web app loaded behind them for a few things (login, some
settings pages, voice recording), talking to it through `src/lib/web.js`.

## Run it

```bash
npm install
UNTIDL_SERVER=https://chat.example.com npx expo start
```

`UNTIDL_SERVER` is the ReTidl Server it connects to (see `app.config.js`; without it, `https://untidl.com`).

## Before you publish your own

- Change the app's name, icons, `ios.bundleIdentifier`, `android.package` and the Expo `owner` / `projectId` in
  `app.json` to your own.
- Add your own `google-services.json` (Firebase, for Android push). It is not in this repository.
- `plugins/adi-registration.js` needs your own Play Console package-ownership snippet (`ADI_SNIPPET`).
- Native modules live in `modules/` (`untidl-call`: calls with the phone's call screen; `untidl-audio`).
- Builds and over-the-air updates use EAS (`eas.json`).
