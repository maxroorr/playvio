'use strict';
/* Chromium paints the base window through a child surface of its own. This keeps mpv's picture window above it. */
let u = null;
function api() {
  if (u) return u; const k = require('koffi'), l = k.load('user32.dll');
  return u = { top: l.func('intptr_t __stdcall GetTopWindow(intptr_t h)'), next: l.func('intptr_t __stdcall GetWindow(intptr_t h, uint32_t c)'), cls: l.func('int __stdcall GetClassNameA(intptr_t h, _Out_ uint8_t *b, int n)'), vis: l.func('int __stdcall IsWindowVisible(intptr_t h)'),
    pos: l.func('int __stdcall SetWindowPos(intptr_t h, intptr_t after, int x, int y, int w, int hh, uint32_t f)'), show: l.func('int __stdcall ShowWindow(intptr_t h, int c)') };
}
function children(h) { const w = api(), o = []; for (let c = w.top(h), n = 0; c && n < 40; c = w.next(c, 2), n++) { const b = Buffer.alloc(96), l = w.cls(c, b, 96); o.push({ h: c, c: b.toString('latin1', 0, l), v: !!w.vis(c) }); } return o; }
/* returns true once mpv's window exists and is in front */
module.exports = base => {
  const w = api(), before = children(base), m = before.find(x => x.c === 'mpv'); if (!m) return false;
  if (before[0].h !== m.h) w.pos(m.h, 0, 0, 0, 0, 0, 0x0001 | 0x0002 | 0x0010 | 0x4000); // no size, no move, no activate, async
  for (const x of before) if (x.c === 'Intermediate D3D Window' && x.v) w.show(x.h, 0);
  return true;
};
