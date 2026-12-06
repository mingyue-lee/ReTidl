# ReTidl Web

The website and the web app. Plain JavaScript modules, HTML and CSS — **no framework and no build step**: the
browser loads `public/js/*.js` directly. ReTidl Server serves this folder (see `../untidl-server`).

## Layout

- `public/index.html` + `public/js/app.js` — the web app (`/app`). Each feature is one module in `public/js/`
  (`chat.js`, `clips.js`, `stories.js`, `voicenote.js`, `settings.js`, …), each starting with a comment that explains it.
- `public/css/app.css` — all of the app's styles, with themes as CSS custom properties.
- `public/*.html` — the legal pages (terms, privacy, child safety). **Write your own** if you run ReTidl: these are
  the original ReTidl's.
- `public/js/i18n.js` — Turkish translations (the English text is the key). `ENGLISH_ONLY` at the top turns them off.

## Desktop app (Windows)

`desktop/` is an Electron window around the web app.

```bash
cd desktop
npm install
npm run app     # try it
npm run dist    # build the Windows installer (into desktop/dist)
```

Point it at your own server in `desktop/electron/main.js`.
