// The crop window every single-photo picker goes through (avatar, banners, server icon, story photo, …):
// drag the photo to move it, zoom with the slider or the mouse wheel, then "Apply" hands back the cut-out part.
//   aspect  width / height of the frame; null = free: the person picks a shape (original, 1:1, 4:3, 16:9, 9:16)
//   round   show the frame as a circle (profile pictures); the saved picture is still a square
// Animated GIFs are never cut here (that would freeze them): they come back untouched, unless `gifRect` is set: then
// a GIF (a File, or the address of one from the GIF picker) is shown and moved/zoomed the same way, and what comes
// back is { file, crop: { x, y, w, h } } (the chosen part as fractions) for the server to cut out, still moving.
// It is set for the profile picture and banner (server/animcrop.js).
import { $, $$, esc } from './util.js';
import { modal } from './ui.js';
import { t } from './i18n.js';

const SHAPES = [['orig', 'Original', 0], ['1', '1:1', 1], ['43', '4:3', 4 / 3], ['169', '16:9', 16 / 9], ['916', '9:16', 9 / 16]];
const OUT_MAX = 2048; // longest side of the picture that comes out

export function cropImage(file, { aspect = null, round = false, title = 'Crop Photo', gifRect = false } = {}) {
  return new Promise((resolve) => {
    const isUrl = typeof file === 'string';
    const moving = gifRect && (isUrl || file?.type === 'image/gif');
    if (!isUrl && (!file || !file.type.startsWith('image/') || (file.type === 'image/gif' && !moving))) return resolve(file);
    const url = isUrl ? file : URL.createObjectURL(file);
    const free = () => { if (!isUrl) URL.revokeObjectURL(url); };
    const img = new Image();
    img.onerror = () => { free(); resolve(isUrl ? null : file); }; // can't show it: let the caller deal with the file
    img.onload = () => {
      const iw = img.naturalWidth, ih = img.naturalHeight;
      const anyShape = !aspect; // (no shape given: the person picks one. Not named free: that is the cleanup above)
      let ratio = aspect || iw / ih;
      let fw = 0, fh = 0, zoom = 1, ox = 0, oy = 0, done = false;
      const m = modal({
        title,
        cls: 'crop-modal',
        submit: 'Apply',
        body: `<div class="crop-stage"><div class="crop-frame ${round ? 'round' : ''}"><img src="${esc(url)}" alt="" draggable="false"></div></div>
          ${anyShape ? `<div class="crop-shapes">${SHAPES.map(([id, name]) => `<button type="button" data-shape="${id}" class="${id === 'orig' ? 'on' : ''}">${t(name)}</button>`).join('')}</div>` : ''}
          <label class="field-label">${t('Zoom')}</label>
          <input type="range" class="crop-zoom" min="100" max="400" value="100">
          <p class="field-hint">${t('Drag the photo to move it. Zoom with the slider or the mouse wheel.')}</p>`,
        onSubmit: async () => {
          const s = Math.max(fw / iw, fh / ih) * zoom;
          if (moving) { // (the server cuts it out, so it keeps moving)
            done = true;
            return resolve({ file: isUrl ? null : file, crop: { x: -ox / s / iw, y: -oy / s / ih, w: fw / s / iw, h: fh / s / ih } });
          }
          const sw = fw / s, sh = fh / s;
          const k = Math.min(1, OUT_MAX / Math.max(sw, sh));
          const cv = document.createElement('canvas');
          cv.width = Math.max(1, Math.round(sw * k));
          cv.height = Math.max(1, Math.round(sh * k));
          cv.getContext('2d').drawImage(img, -ox / s, -oy / s, sw, sh, 0, 0, cv.width, cv.height);
          const blob = await new Promise((ok) => cv.toBlob(ok, 'image/png'));
          done = true;
          resolve(blob ? new File([blob], file.name.replace(/\.\w+$/, '') + '.png', { type: 'image/png' }) : file);
        },
        onClose: () => { free(); if (!done) resolve(null); },
      });
      const stage = $('.crop-stage', m.el), frame = $('.crop-frame', m.el), pic = $('img', frame), slider = $('.crop-zoom', m.el);
      const draw = () => {
        const s = Math.max(fw / iw, fh / ih) * zoom;
        ox = Math.min(0, Math.max(fw - iw * s, ox));
        oy = Math.min(0, Math.max(fh - ih * s, oy));
        pic.style.width = iw * s + 'px';
        pic.style.height = ih * s + 'px';
        pic.style.transform = `translate(${ox}px, ${oy}px)`;
      };
      /** size the frame for the shape, as big as fits, and start with the photo centred */
      const layout = () => {
        const maxW = Math.min(440, stage.clientWidth || 440), maxH = Math.min(380, window.innerHeight * 0.5);
        fw = Math.min(maxW, maxH * ratio);
        fh = fw / ratio;
        frame.style.width = fw + 'px';
        frame.style.height = fh + 'px';
        const s = Math.max(fw / iw, fh / ih) * zoom;
        ox = (fw - iw * s) / 2;
        oy = (fh - ih * s) / 2;
        draw();
      };
      /** zoom around a point of the frame (its centre for the slider) */
      const setZoom = (z, cx = fw / 2, cy = fh / 2) => {
        const old = Math.max(fw / iw, fh / ih) * zoom;
        zoom = Math.max(1, Math.min(4, z));
        const s = Math.max(fw / iw, fh / ih) * zoom;
        ox = cx - ((cx - ox) / old) * s;
        oy = cy - ((cy - oy) / old) * s;
        slider.value = Math.round(zoom * 100);
        draw();
      };
      slider.oninput = () => setZoom(slider.value / 100);
      frame.addEventListener('wheel', (e) => { e.preventDefault(); const r = frame.getBoundingClientRect(); setZoom(zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1), e.clientX - r.left, e.clientY - r.top); }, { passive: false });
      let drag = null;
      frame.addEventListener('pointerdown', (e) => { drag = { x: e.clientX - ox, y: e.clientY - oy }; try { frame.setPointerCapture(e.pointerId); } catch { /* fine without */ } e.preventDefault(); });
      frame.addEventListener('pointermove', (e) => { if (!drag) return; ox = e.clientX - drag.x; oy = e.clientY - drag.y; draw(); });
      for (const ev of ['pointerup', 'pointercancel']) frame.addEventListener(ev, () => { drag = null; });
      m.el.addEventListener('click', (e) => {
        const b = e.target.closest('[data-shape]');
        if (!b) return;
        ratio = SHAPES.find(([id]) => id === b.dataset.shape)[2] || iw / ih;
        $$('[data-shape]', m.el).forEach((x) => x.classList.toggle('on', x === b));
        zoom = 1;
        slider.value = 100;
        layout();
      });
      layout();
    };
    img.src = url;
  });
}
