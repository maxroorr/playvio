'use strict';
/* PLAYVIO desktop. Two windows move as one: `base` holds the mpv picture, `ov` is the transparent interface on top. */
const { app, BrowserWindow, ipcMain, dialog, shell, screen, protocol, net: enet, powerSaveBlocker, nativeImage } = require('electron');
const { spawn } = require('child_process');
const net = require('net'), fs = require('fs'), path = require('path'), os = require('os'), http = require('http'), crypto = require('crypto');
const WIN = process.platform === 'win32', fsp = fs.promises;
const UI = app.isPackaged ? path.join(__dirname, 'ui') : path.join(__dirname, '..', 'ui');
const RES = app.isPackaged ? process.resourcesPath : path.join(__dirname, 'res');
const MPV = process.env.PLX_MPV || (WIN ? path.join(RES, 'engine', 'mpv.exe') : 'mpv');
const SHD = app.isPackaged ? path.join(RES, 'shaders') : path.join(UI, 'shaders');
const VID = new Set('mkv mp4 avi mov wmv flv webm m4v mpg mpeg ts m2ts mts vob 3gp 3g2 ogv rmvb rm asf divx f4v mxf dv wtv y4m'.split(' '));
const AUD = new Set('mp3 flac wav m4a aac ogg opus wma ape wv aiff aif alac ac3 dts mka amr mid tta dsf dff'.split(' '));
const SUB = new Set('srt ass ssa vtt sub sup idx smi lrc'.split(' ')), M3U = new Set(['m3u']);

if (!process.windowsStore) app.setAppUserModelId('com.nexora.playvio');
if (process.env.PLX_DATA) app.setPath('userData', process.env.PLX_DATA);
app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion');
// nothing goes online unless the person opens a link: no dictionary, component or variations downloads
for (const s of ['disable-component-update', 'disable-background-networking', 'no-pings']) app.commandLine.appendSwitch(s);
if (!app.requestSingleInstanceLock()) { app.quit(); process.exit(0); }
protocol.registerSchemesAsPrivileged([{ scheme: 'plx', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);

const DATA = app.getPath('userData'), TH = path.join(DATA, 'stills'), TMP = path.join(os.tmpdir(), 'playvio-' + process.pid);
fs.mkdirSync(TH, { recursive: true }); fs.mkdirSync(TMP, { recursive: true });
const load = (n, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, n + '.json'), 'utf8')); } catch { return d; } };
const pend = new Map();
function store(n, v) { pend.set(n, v); clearTimeout(store.t); store.t = setTimeout(flush, 400); }
function flush() { for (const [n, v] of pend) { const f = path.join(DATA, n + '.json'); try { fs.writeFileSync(f + '.tmp', JSON.stringify(v)); fs.renameSync(f + '.tmp', f); } catch {} } pend.clear(); }

let base, ov, mpv, items = load('library', []), meta = load('meta', {}), folders = load('folders', null), full = false, mini = null, ready = false, startFiles = [], cur = null, blocker = null;
if (!folders) folders = ['videos', 'music', 'downloads'].map(k => { try { return app.getPath(k); } catch { return null; } }).filter(p => p && fs.existsSync(p));
const send = (...a) => { if (ov && !ov.isDestroyed()) ov.webContents.send('e', ...a); };

/* ---------- files ---------- */
const ext = p => path.extname(p).slice(1).toLowerCase();
const kindOf = p => { const e = ext(p); return VID.has(e) ? 'video' : AUD.has(e) ? 'audio' : SUB.has(e) ? 'sub' : M3U.has(e) ? 'm3u' : ''; };
async function item(p) { try { const s = await fsp.stat(p); if (!s.isFile()) return null; return { path: p, name: path.basename(p), dir: path.dirname(p), size: s.size, mtime: s.mtimeMs, kind: kindOf(p) || 'video' }; } catch { return null; } }
async function walk(dir, out, depth = 0) {
  if (depth > 7 || out.length > 40000) return;
  let l; try { l = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
  const jobs = [];
  for (const d of l) {
    if (d.name.startsWith('.') || d.name.startsWith('$') || d.name === 'node_modules') continue;
    const p = path.join(dir, d.name);
    if (d.isDirectory()) await walk(p, out, depth + 1);
    else if (/^(video|audio)$/.test(kindOf(p))) jobs.push(item(p));
  }
  for (const i of await Promise.all(jobs)) if (i && i.size > 4096) out.push(i);
}
let scanning = null;
const scan = () => scanning ??= (async () => {
  const out = [], seen = new Set(); for (const f of folders) await walk(f, out);
  items = out.filter(i => !seen.has(i.path) && seen.add(i.path)); store('library', items); scanning = null; return items;
})();
let watchT; const watchers = [];
function watch() {
  while (watchers.length) try { watchers.pop().close(); } catch {}
  for (const f of folders) try { const w = fs.watch(f, { recursive: WIN }, (_e, n) => { if (n && !kindOf(String(n)) && path.extname(String(n))) return; clearTimeout(watchT); watchT = setTimeout(async () => send('lib', await scan()), 4000); }); w.on('error', () => {}); watchers.push(w); } catch {}
}

/* ---------- mpv over its IPC pipe ---------- */
class Mpv {
  constructor(args, name) { this.sock = WIN ? `\\\\.\\pipe\\playvio-${process.pid}-${name}` : path.join(TMP, name + '.sock'); this.n = 0; this.w = new Map(); this.ev = () => {}; this.q = [];
    this.p = spawn(MPV, [...args, '--input-ipc-server=' + this.sock], { windowsHide: true, stdio: 'ignore' });
    this.p.on('error', e => { this.dead = true; this.onDown?.(e.message); }); this.p.on('exit', () => { this.dead = true; for (const [, [, j]] of this.w) j(new Error('closed')); this.w.clear(); this.onDown?.(); });
    this.up = this.connect(); this.up.catch(() => {}); }
  async connect() {
    for (let i = 0; i < 300 && !this.dead; i++) {
      const ok = await new Promise(r => { const s = net.connect(this.sock); s.once('connect', () => { this.s = s; r(true); }); s.once('error', () => r(false)); });
      if (ok) { let b = ''; this.s.setEncoding('utf8'); this.s.on('error', () => {}); this.s.on('data', d => { b += d; let i; while ((i = b.indexOf('\n')) >= 0) { const l = b.slice(0, i); b = b.slice(i + 1); let m; try { m = JSON.parse(l); } catch { continue; }
        if (m.request_id && this.w.has(m.request_id)) { const [a, j] = this.w.get(m.request_id); this.w.delete(m.request_id); m.error === 'success' ? a(m.data) : j(new Error(m.error)); } else if (m.event) this.ev(m); } }); return; }
      await new Promise(r => setTimeout(r, 25));
    } throw new Error('engine did not start');
  }
  async cmd(...c) { await this.up; if (this.dead) throw new Error('closed'); const id = ++this.n; return new Promise((a, j) => { this.w.set(id, [a, j]); this.s.write(JSON.stringify({ command: c, request_id: id }) + '\n'); }); }
  kill() { this.dead = true; try { this.s?.write('{"command":["quit"]}\n'); } catch {} setTimeout(() => { try { this.p.kill(); } catch {} }, 250); }
}
const QUIET = ['--no-config', '--idle=yes', '--no-terminal', '--load-scripts=no', '--ytdl=no', '--osc=no', '--input-default-bindings=no'];
const OBS = ['time-pos', 'duration', 'pause', 'volume', 'mute', 'speed', 'track-list', 'chapter-list', 'aid', 'sid', 'demuxer-cache-time', 'paused-for-cache', 'width', 'height', 'eof-reached'];
let sticky = new Map(), restarts = 0, engineUp; const engine = new Promise(r => { engineUp = r; });
function startMpv() {
  const h = base.getNativeWindowHandle(), wid = h.length >= 8 ? h.readBigUInt64LE().toString() : String(h.readUInt32LE());
  mpv = new Mpv([...QUIET, '--wid=' + wid, '--force-window=yes', '--keep-open=yes', '--hwdec=auto-safe', '--osd-level=0', '--input-cursor=no', '--input-vo-keyboard=no', '--volume-max=200', '--sub-auto=fuzzy', '--sub-file-paths=subs:subtitles:Subs:Subtitles',
    '--cursor-autohide=no', '--background-color=#000000', '--profile=fast', '--video-sync=audio', '--cache=auto', '--demuxer-max-bytes=256MiB', '--demuxer-max-back-bytes=96MiB', '--screenshot-format=png', '--network-timeout=20', '--user-agent=PLAYVIO', ...(WIN ? [] : []), ...(process.env.PLX_ARGS ? process.env.PLX_ARGS.split(' ') : [])].filter(a => WIN || !a.startsWith('--background-color')), 'main');
  let last = 0;
  mpv.ev = m => {
    if (m.event === 'property-change') { if (m.name === 'time-pos') { const n = Date.now(); if (n - last < 70) return; last = n; R.time = m.data || 0; } else if (m.name in R) R[m.name] = m.data; send('prop', m.name, m.data ?? null); }
    else if (m.event === 'file-loaded') { send('loaded'); raisePicture(); }
    else if (m.event === 'end-file' && m.reason === 'error') send('failed', nicer(m.file_error));
  };
  const me = mpv; mpv.onDown = msg => { if (me !== mpv || app.quitting) return; if (restarts++ < 3 && !msg) { startMpv(); raiseSoon(); send('failed', 'The player engine stopped on this file and was restarted.'); } else send('failed', 'The player engine could not start. Reinstall PLAYVIO, or allow it in your antivirus.'); };
  mpv.up.then(() => { OBS.forEach((o, i) => mpv.cmd('observe_property', i + 1, o).catch(() => {})); for (const [k, v] of sticky) mpv.cmd('set_property', k, v).catch(() => {}); }).catch(() => {});
}
const nicer = e => ({ 'loading failed': 'The file or link could not be opened. It may have moved, or the address is offline.', 'unrecognized file format': 'This is not a media file PLAYVIO can read, or it is damaged.', 'no audio or video data played': 'There is no picture or sound in this file.' }[e] || (e ? 'The engine reported: ' + e + '.' : ''));
const STICKY = /^(volume|hwdec|alang|slang|scale|cscale|dscale|deband|sub-(font|pos|color|bold|border|back))/;

/* one background mpv makes stills, seek previews and reads file details */
let helper, hq = Promise.resolve(), hcur = null, hT;
const help = f => { const r = hq.then(f, f); hq = r.catch(() => {}); return r; };
function getHelper() { clearTimeout(hT); hT = setTimeout(() => { helper?.kill(); helper = null; hcur = null; }, 90000);
  if (!helper || helper.dead) { hcur = null; helper = new Mpv([...QUIET, '--vo=null', '--ao=null', '--pause', '--hwdec=no', '--vd-lavc-threads=2', '--vd-lavc-skiploopfilter=all', '--vd-lavc-fast', '--sid=no', '--hr-seek=no', '--audio-display=embedded-first', '--screenshot-format=jpg', '--screenshot-jpeg-quality=78', '--demuxer-max-bytes=24MiB', '--demuxer-readahead-secs=0', '--vf=scale=400:-2', '--sws-scaler=fast-bilinear', '--aid=no'], 'helper' + Date.now()); }
  return helper; }
const once = (m, names, ms = 9000) => new Promise((a, j) => { const t = setTimeout(() => { m.ev = () => {}; j(new Error('slow')); }, ms); m.ev = e => { if (e.event === 'end-file' && e.reason === 'error') { clearTimeout(t); j(new Error('bad')); } else if (names.includes(e.event)) { clearTimeout(t); a(e); } }; });
async function hload(p) { const h = getHelper(); await h.up; if (hcur === p) return h; hcur = null; const w = once(h, ['playback-restart']); w.catch(() => {}); await h.cmd('set_property', 'aid', kindOf(p) === 'audio' ? 'auto' : 'no'); await h.cmd('loadfile', p, 'replace'); await w; hcur = p; return h; }
const g = (h, k) => h.cmd('get_property', k).catch(() => null);
const key = p => crypto.createHash('sha1').update(p).digest('hex').slice(0, 24);
async function still(p) {
  const s = await fsp.stat(p), f = path.join(TH, key(p + s.mtimeMs) + '.jpg');
  if (fs.existsSync(f) && meta[p]?.m === s.mtimeMs) return f; if (meta[p]?.m === s.mtimeMs && meta[p].none) return null;
  return help(async () => {
    let h;
    const au = kindOf(p) === 'audio', m = { m: s.mtimeMs };
    try { h = await hload(p); } catch { m.none = true; meta[p] = { ...meta[p], ...m }; store('meta', meta); send('meta', p, m); return null; }
    m.dur = await g(h, 'duration') || 0; const tl = await g(h, 'track-list') || [], v = tl.find(t => t.type === 'video'); m.w = v?.['demux-w'] || 0; m.h = v?.['demux-h'] || 0; if (au) { Object.assign(m, tags(await g(h, 'metadata'))); m.w = m.h = 0; }
    if (au && !v) m.none = true; else try { if (!au && m.dur > 8) { const w = once(h, ['playback-restart'], 5000); w.catch(() => {}); await h.cmd('seek', m.dur * .18, 'absolute+keyframes'); await w.catch(() => {}); }
      await h.cmd('screenshot-to-file', f, 'video'); } catch { m.none = true; }
    meta[p] = m; store('meta', meta); send('meta', p, m); return fs.existsSync(f) ? f : null;
  });
}
const tags = t => { const o = {}; for (const k in t || {}) o[k.toLowerCase()] = t[k]; const r = {}; if (o.title) r.title = o.title; if (o.artist || o.album_artist) r.artist = o.artist || o.album_artist; if (o.album) r.album = o.album; return r; };
let pvTok = 0;
async function preview(p, t) { const k = ++pvTok; return help(async () => { if (k !== pvTok) return null; const h = await hload(p), f = path.join(TMP, 'pv.jpg'); const w = once(h, ['playback-restart'], 2500); w.catch(() => {}); await h.cmd('seek', t, 'absolute+keyframes'); await w; await h.cmd('screenshot-to-file', f, 'video'); return 'data:image/jpeg;base64,' + (await fsp.readFile(f)).toString('base64'); }); }

/* ---------- windows ---------- */
const bnd = () => { if (full) return base.getBounds(); if (WIN && base.isMaximized()) return screen.getDisplayMatching(base.getBounds()).workArea; return base.getBounds(); };
function sync() { if (!ov || ov.isDestroyed()) return; const b = bnd(), o = ov.getBounds(); if (b.x !== o.x || b.y !== o.y || b.width !== o.width || b.height !== o.height) ov.setBounds(b); }
const state = () => send('win', { full, max: base.isMaximized(), mini: !!mini });
function raisePicture() { if (!WIN || !base || base.isDestroyed()) return true; try { return require('./order')(Number(base.getNativeWindowHandle().readBigUInt64LE())); } catch { return true; } }
/* the picture window appears a moment after the engine starts, so look for it until it is there */
function raiseSoon() { let n = 0; const t = setInterval(() => { if (raisePicture() || ++n > 80) clearInterval(t); }, 50); for (const d of [400, 1200, 3000]) setTimeout(raisePicture, d); }
let track = null;
function pointer(mode, dir) {
  clearInterval(track); const c0 = screen.getCursorScreenPoint(); let b0 = base.getBounds(); if (full) return;
  if (mode === 'drag' && base.isMaximized()) { const r = (c0.x - b0.x) / b0.width; base.unmaximize(); const n = base.getBounds(); b0 = { x: Math.round(c0.x - n.width * r), y: c0.y - 18, width: n.width, height: n.height }; base.setBounds(b0); }
  const min = mini ? [260, 150] : [760, 480]; let lx = c0.x, ly = c0.y, n = 0;
  track = setInterval(() => {
    const c = screen.getCursorScreenPoint(); if (++n > 7500) return clearInterval(track); if (c.x === lx && c.y === ly) return; lx = c.x; ly = c.y; const dx = c.x - c0.x, dy = c.y - c0.y, b = { ...b0 };
    if (mode === 'drag') { b.x += dx; b.y += dy; }
    else { if (dir.includes('e')) b.width = Math.max(min[0], b0.width + dx); if (dir.includes('s')) b.height = Math.max(min[1], b0.height + dy); if (dir.includes('w')) { b.width = Math.max(min[0], b0.width - dx); b.x = b0.x + b0.width - b.width; } if (dir.includes('n')) { b.height = Math.max(min[1], b0.height - dy); b.y = b0.y + b0.height - b.height; } }
    base.setBounds(b); sync();
  }, 8);
  pointer.mode = mode;
}
function drop() { if (!track) return; clearInterval(track); track = null; if (pointer.mode !== 'drag' || mini || full) return; const c = screen.getCursorScreenPoint(), d = screen.getDisplayNearestPoint(c), w = d.workArea;
  if (c.y <= d.bounds.y + 2) base.maximize(); else if (c.x <= d.bounds.x + 2) base.setBounds({ x: w.x, y: w.y, width: w.width >> 1, height: w.height }); else if (c.x >= d.bounds.x + d.bounds.width - 3) base.setBounds({ x: w.x + (w.width >> 1), y: w.y, width: w.width >> 1, height: w.height }); sync(); }
let before = null;
const front = v => { for (const w of [base, ov]) w.setAlwaysOnTop(v, 'screen-saver'); };
/* Windows sends a window to the back when it leaves its own full screen mode, so the window is simply sized to the display */
function toggleFull() {
  if (mini) toggleMini();
  if (!full) { before = { b: base.getNormalBounds(), max: base.isMaximized() }; if (before.max) base.unmaximize(); full = true; const d = screen.getDisplayMatching(before.b).bounds, e = WIN ? 1 : 0; base.setBounds({ x: d.x - e, y: d.y - e, width: d.width + e * 2, height: d.height + e * 2 }); front(true); } /* one pixel over, to hide the window's own border */
  else { full = false; front(false); base.setBounds(before.b); if (before.max) base.maximize(); }
  sync(); setTimeout(sync, 60); setTimeout(() => { sync(); raisePicture(); ov.focus(); }, 200); state();
}
function toggleMini() {
  if (mini) { const m = mini; mini = null; base.setMinimumSize(760, 480); front(false); base.setBounds(m.b); if (m.max) base.maximize(); }
  else { if (full) toggleFull(); mini = { b: base.getNormalBounds(), max: base.isMaximized() }; if (mini.max) base.unmaximize(); base.setMinimumSize(260, 150); const w = screen.getDisplayMatching(mini.b).workArea, W = 440, r = R.height && R.width ? R.height / R.width : .5625, H = Math.round(Math.min(W * r, w.height * .6)); front(true); base.setBounds({ x: w.x + w.width - W - 20, y: w.y + w.height - H - 20, width: W, height: H });  }
  sync(); setTimeout(sync, 80); setTimeout(() => { sync(); raisePicture(); ov.focus(); }, 200); state();
}
function bars() { if (!WIN || !base) return; const I = n => nativeImage.createFromPath(path.join(__dirname, 'thumbar', n + '.png')); try { base.setThumbarButtons(cur ? [{ tooltip: 'Previous', icon: I('prev'), click: () => send('cmd', 'prev') }, { tooltip: cur.pause ? 'Play' : 'Pause', icon: I(cur.pause ? 'play' : 'pause'), click: () => send('cmd', 'pp') }, { tooltip: 'Next', icon: I('next'), click: () => send('cmd', 'next') }] : []); } catch {} }

/* ---------- phone remote: off until asked for, needs the code in the link ---------- */
let srv = null, tok = '', remT; const R = { time: 0, width: 0, height: 0 }; let waitState = [];
const lan = () => { const l = []; for (const [n, a] of Object.entries(os.networkInterfaces())) for (const i of a) if (i.family === 'IPv4' && !i.internal) l.push([/vethernet|virtual|vmware|hyper|wsl|tailscale|docker/i.test(n) ? 1 : 0, i.address]); return l.sort((a, b) => a[0] - b[0])[0]?.[1] || '127.0.0.1'; };
const OKC = new Set(['pp', 'next', 'prev', 'seek', 'seekto', 'vol', 'mute', 'full', 'sub', 'item', 'stop']);
async function remote(onoff) {
  if (!onoff) { srv?.close(); srv?.closeAllConnections?.(); srv = null; return null; }
  if (!srv) {
    tok = crypto.randomBytes(9).toString('base64url'); const page = fs.readFileSync(path.join(__dirname, 'remote.html'), 'utf8');
    srv = http.createServer((q, s) => {
      const u = new URL(q.url, 'http://x'), [, t, what] = u.pathname.split('/');
      const a = Buffer.from(String(t)), b = Buffer.from(tok); if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) { s.writeHead(404); return s.end(); }
      if (!what) { s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' }); return s.end(page); }
      if (what === 'state') { const t = setTimeout(() => { s.writeHead(503); s.end(); }, 3000); waitState.push(v => { clearTimeout(t); if (!s.writableEnded) { s.writeHead(200, { 'content-type': 'application/json' }); s.end(JSON.stringify(v)); } }); return send('remotestate'); }
      if (what === 'do' && q.method === 'POST') { const c = u.searchParams.get('c'), v = Number(u.searchParams.get('v') || 0); if (OKC.has(c) && Number.isFinite(v)) send('cmd', c, v); s.writeHead(204); return s.end(); }
      s.writeHead(404); s.end();
    });
    await new Promise((a, j) => { srv.once('error', e => e.code === 'EADDRINUSE' ? srv.listen(0, a) : j(e)); srv.listen(8765, a); });
  }
  const url = `http://${lan()}:${srv.address().port}/${tok}/`; let qr = ''; try { qr = await require('qrcode').toDataURL(url, { width: 420, margin: 1, color: { dark: '#17122a' } }); } catch {}
  return { url, qr };
}

/* ---------- calls from the interface ---------- */
const FILT = { media: [{ name: 'Video And Audio', extensions: [...VID, ...AUD, 'm3u'] }, { name: 'All Files', extensions: ['*'] }], sub: [{ name: 'Subtitles', extensions: [...SUB] }], m3u: [{ name: 'M3U Playlist', extensions: ['m3u', 'm3u8'] }] };
const SAVES = new Set(['settings', 'history', 'favs', 'playlists', 'streams', 'bookmarks', 'intros']);
const freeName = (dir, n, e) => { n = n.replace(/[<>:"/\\|?*\x00-\x1f]/g, ' ').trim().slice(0, 90) || 'Clip'; let i = 1, p = path.join(dir, `${n}.${e}`); while (fs.existsSync(p)) p = path.join(dir, `${n} ${++i}.${e}`); return p; };
const api = {
  async boot() { const db = {}; for (const k of SAVES) db[k] = load(k, undefined); return { platform: process.platform, phone: false, version: app.getVersion(), db, meta, items, folders, hwdec: 'auto-safe', thumb: 'plx://still/?p=' }; },
  async ready() { ready = true; watch(); setTimeout(async () => send('lib', await scan()), 300); if (startFiles.length) { const l = await api.items(startFiles); startFiles = []; if (l.length) send('open', l); } },
  save(k, v) { if (SAVES.has(k)) store(k, v); }, library: () => items,
  async items(ps) { const o = []; for (const p of ps) { if (/^[a-z]{3,}:\/\//i.test(p)) { o.push({ path: p, name: p, dir: '', kind: 'stream' }); continue; } let s; try { s = await fsp.stat(p); } catch { continue; } if (s.isDirectory()) { const l = []; await walk(p, l); l.sort((a, b) => a.path.localeCompare(b.path, undefined, { numeric: true })); o.push(...l); } else { const i = await item(p); i && o.push(i); } } return o; },
  async siblings(p) { const d = path.dirname(p), l = (await fsp.readdir(d)).filter(n => kindOf(n) === kindOf(p)); const o = (await Promise.all(l.map(n => item(path.join(d, n))))).filter(Boolean); return o.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })); },
  async pick(k) { const r = await dialog.showOpenDialog(ov, { properties: k === 'm3u' ? ['openFile'] : ['openFile', 'multiSelections'], filters: FILT[k] }); if (r.canceled) return []; const l = await api.items(r.filePaths); if (k !== 'media') l.forEach(i => i.kind = k); return l; },
  async addFolder() { const r = await dialog.showOpenDialog(ov, { properties: ['openDirectory'] }); if (r.canceled) return null; const f = r.filePaths[0]; if (!folders.includes(f)) folders.push(f); store('folders', folders); watch(); (async () => { await scanning; send('lib', await scan()); })(); return { folders }; },
  async rmFolder(i) { folders.splice(i, 1); store('folders', folders); watch(); await scanning; await scan(); return { folders, items }; },
  cmd: async a => { await engine; return mpv.cmd(...a); }, get: async k => { await engine; return mpv.cmd('get_property', k); },
  async set(k, v) { if (STICKY.test(k)) sticky.set(k, v); await engine; return mpv.cmd('set_property', k, v); },
  async shaders(l) { await engine; await mpv.cmd('change-list', 'glsl-shaders', 'clr', ''); for (const n of l) if (/^[a-z]+$/.test(n)) await mpv.cmd('change-list', 'glsl-shaders', 'append', path.join(SHD, n + '.glsl')); },
  preload: p => help(() => hload(p)).then(() => true, () => false), preview,
  async shot() { await engine; const d = path.join(app.getPath('pictures'), 'PLAYVIO'); await fsp.mkdir(d, { recursive: true }); const f = freeName(d, (cur?.title || 'Frame') + ' ' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-'), 'png'); await mpv.cmd('screenshot-to-file', f, 'subtitles'); return f; },
  async clip({ path: p, a, b, type, name }) {
    const d = path.join(app.getPath(type === 'mp3' ? 'music' : 'videos'), 'PLAYVIO Clips'); await fsp.mkdir(d, { recursive: true }); const f = freeName(d, name, type), A = ['--no-config', '--no-terminal', '--ytdl=no', p, '--start=' + a, '--end=' + b, '--o=' + f, '--hwdec=no'];
    if (type === 'mp4') A.push('--ovc=libx264', '--ovcopts=preset=veryfast,crf=19', '--oac=aac', '--oacopts=b=192k', '--vf=format=yuv420p', '--ofopts=movflags=+faststart'); else if (type === 'gif') A.push('--no-audio', '--of=gif', '--ovc=gif', '--vf=lavfi=[fps=14,scale=480:-2:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=bayer]'); else A.push('--no-video', '--oac=libmp3lame', '--oacopts=b=256k');
    spawn(MPV, A, { windowsHide: true, stdio: 'ignore' }).on('exit', c => { const ok = c === 0 && fs.existsSync(f) && fs.statSync(f).size > 200; send('clip', ok, f); if (ok) shell.showItemInFolder(f); }).on('error', () => send('clip', false, f));
  },
  async fetchText(u) { const r = await enet.fetch(u, { headers: { 'user-agent': 'PLAYVIO' } }); if (!r.ok) throw new Error(String(r.status)); return (await r.text()).slice(0, 3e7); },
  readText: p => fsp.readFile(p, 'utf8'), reveal: p => shell.showItemInFolder(p), trash: p => shell.trashItem(p),
  win(v, d) { if (v === 'min') { if (mini) toggleMini(); base.minimize(); } else if (v === 'max') { if (full) return toggleFull(); base.isMaximized() ? base.unmaximize() : base.maximize(); sync(); } else if (v === 'close') quit(); else if (v === 'full') toggleFull(); else if (v === 'mini') toggleMini(); else if (v === 'drop') drop(); else pointer(v, d); },
  now(n) { cur = n; bars(); const t = n ? n.title + ' - PLAYVIO' : 'PLAYVIO'; base.setTitle(t); base.setProgressBar(n && n.dur ? Math.min(1, n.time / n.dur) : -1, { mode: n?.pause ? 'paused' : 'normal' }); const on = n && !n.pause && !n.audio; if (on && blocker === null) blocker = powerSaveBlocker.start('prevent-display-sleep'); else if (!on && blocker !== null) { powerSaveBlocker.stop(blocker); blocker = null; } },
  remote, remotestate(v) { const w = waitState; waitState = []; w.forEach(f => f(v)); },
  policy: () => shell.openExternal('https://playvio.nexorallc.co/privacy'), defapp: () => shell.openExternal('ms-settings:defaultapps'), licences: () => shell.openPath(path.join(RES, 'licences')), screen() {}, levels: () => ({ vol: 50, br: 50 }), bars() {}, bg() {}
};
ipcMain.handle('c', (e, n, ...a) => { if (e.sender !== ov.webContents) return; if (!Object.hasOwn(api, n)) return; return api[n](...a); });

function quit() { if (app.quitting) return; app.quitting = true; flush(); const b = load('window', {}); if (!mini && !full) { store('window', { ...b, b: base.getNormalBounds(), max: base.isMaximized() }); } flush(); srv?.close(); mpv?.kill(); helper?.kill(); try { ov.hide(); base.hide(); } catch {} setTimeout(() => { fs.rmSync(TMP, { recursive: true, force: true }); app.exit(0); }, 350); }
const args = a => a.slice(app.isPackaged ? 1 : 2).filter(x => !x.startsWith('-') && x !== '.');
app.on('second-instance', async (_e, a, cwd) => { if (base.isMinimized()) base.restore(); ov.focus(); const l = await api.items(a.slice(1).filter(x => !x.startsWith('-') && !/electron|main\.js$|^\.$/.test(x) && x !== process.execPath).map(x => /^[a-z]{3,}:\/\//i.test(x) ? x : path.resolve(cwd, x))); if (l.length) send('open', l); });
app.on('window-all-closed', quit);

app.whenReady().then(() => {
  require('electron').session.defaultSession.setSpellCheckerEnabled(false);
  startFiles = args(process.argv).map(x => /^[a-z]{3,}:\/\//i.test(x) ? x : path.resolve(x));
  protocol.handle('plx', async rq => { const u = new URL(rq.url); if (u.host === 'still') { try { const f = await still(u.searchParams.get('p')); if (f) return new Response(await fsp.readFile(f), { headers: { 'content-type': 'image/jpeg', 'cache-control': 'max-age=31536000' } }); } catch {} } return new Response(null, { status: 404 }); });
  const w = load('window', {}); let b = w.b; if (!b || !screen.getAllDisplays().some(d => b.x < d.bounds.x + d.bounds.width - 80 && b.x + b.width > d.bounds.x + 80 && b.y >= d.bounds.y - 10 && b.y < d.bounds.y + d.bounds.height - 80)) { const a = screen.getPrimaryDisplay().workArea, W = Math.min(1280, a.width - 40), H = Math.min(780, a.height - 40); b = { x: a.x + (a.width - W >> 1), y: a.y + (a.height - H >> 1), width: W, height: H }; }
  base = new BrowserWindow({ ...b, minWidth: 760, minHeight: 480, frame: false, show: false, backgroundColor: '#17122a', title: 'PLAYVIO', icon: path.join(__dirname, WIN ? 'icon.ico' : 'icon.png'), webPreferences: { spellcheck: false, sandbox: true } });
  ov = new BrowserWindow({ ...b, parent: base, frame: false, transparent: true, hasShadow: false, resizable: false, maximizable: false, minimizable: false, fullscreenable: false, skipTaskbar: true, show: false, title: 'PLAYVIO', webPreferences: { spellcheck: false, preload: path.join(__dirname, 'preload.js'), contextIsolation: true, sandbox: true, backgroundThrottling: false, spellcheck: false } });
  ov.webContents.setWindowOpenHandler(() => ({ action: 'deny' })); ov.webContents.on('will-navigate', e => e.preventDefault());
  if (process.env.PLX_LOG) ov.webContents.on('console-message', e => console.log('UI', e.message, e.lineNumber));
  for (const e of ['move', 'resize', 'maximize', 'unmaximize', 'restore']) base.on(e, () => { sync(); if (e !== 'move') setTimeout(raisePicture, 60); if (e.includes('max')) state(); });
  ov.on('blur', () => setTimeout(() => { if (full && !app.quitting && !BrowserWindow.getFocusedWindow()) front(false); }, 120)); ov.on('focus', () => { if (full) front(true); }); base.on('focus', () => { raisePicture(); ov.focus(); }); base.on('close', e => { if (!app.quitting) { e.preventDefault(); quit(); } }); ov.on('close', e => { if (!app.quitting) { e.preventDefault(); quit(); } });
  ov.once('ready-to-show', () => { base.show(); if (w.max) base.maximize(); sync(); ov.show(); sync(); ov.focus();
    /* the picture window has to be created after the base window's own surfaces, so that it lands on top of them */
    setTimeout(() => { startMpv(); engineUp(); raiseSoon(); }, WIN ? 120 : 0); });
  base.loadURL('data:text/html,<body style="background:%2317122a">'); ov.loadFile(path.join(UI, 'index.html'));
});
process.on('uncaughtException', e => { if (process.env.PLX_LOG) console.log('MAIN', e); });
process.on('unhandledRejection', e => { if (process.env.PLX_LOG) console.log('REJ', e?.message); });
