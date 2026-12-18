// Cloudflare Pages keeps files under 25 MB, so each download is stored in parts and sent as one file. Resuming works.
export async function onRequest({ request, params, env }) {
  if (!/^(GET|HEAD)$/.test(request.method)) return new Response('Not Allowed', { status: 405 });
  const at = p => env.ASSETS.fetch(new URL('/dl/' + p, request.url));
  const list = await (await at('list.json')).json().catch(() => ({})), f = Object.hasOwn(list, params.name) ? list[params.name] : null;
  if (!f) return new Response('Not Found', { status: 404 });
  const size = f.parts.reduce((a, p) => a + p.size, 0); let a = 0, b = size - 1, part = false;
  const tag = `"${f.sha256.slice(0, 32)}"`, r = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || ''), ir = request.headers.get('if-range');
  if (r && (r[1] || r[2]) && (!ir || ir === tag)) {
    if (r[1]) { a = +r[1]; if (r[2]) b = Math.min(b, +r[2]); } else a = Math.max(0, size - +r[2]);
    if (a > b || a >= size) return new Response(null, { status: 416, headers: { 'content-range': `bytes */${size}` } }); part = true;
  }
  const h = { 'content-type': f.type, 'content-disposition': `attachment; filename="${f.save}"`, 'accept-ranges': 'bytes', etag: tag, 'cache-control': 'no-cache', 'content-length': String(b - a + 1), 'x-content-type-options': 'nosniff' };
  if (part) h['content-range'] = `bytes ${a}-${b}/${size}`;
  if (request.method === 'HEAD') return new Response(null, { status: part ? 206 : 200, headers: h });
  const out = new FixedLengthStream(b - a + 1);
  (async () => {
    let pos = 0;
    try {
      for (const p of f.parts) {
        const s = Math.max(a, pos) - pos, e = Math.min(b + 1, pos + p.size) - pos; pos += p.size; if (s >= e) continue;
        const q = await at(p.name); if (!q.ok) throw new Error('part');
        if (s === 0 && e === p.size) { await q.body.pipeTo(out.writable, { preventClose: true }); continue; }
        const w = out.writable.getWriter(), rd = q.body.getReader(); let c = 0;
        for (;;) { const { done, value } = await rd.read(); if (done || c >= e) { rd.cancel().catch(() => {}); break; } const x = Math.max(0, s - c), y = Math.min(value.length, e - c); if (y > x) await w.write(value.subarray(x, y)); c += value.length; }
        w.releaseLock();
      }
      await out.writable.close();
    } catch (x) { out.writable.abort(x).catch(() => {}); }
  })();
  return new Response(out.readable, { status: part ? 206 : 200, headers: h });
}
