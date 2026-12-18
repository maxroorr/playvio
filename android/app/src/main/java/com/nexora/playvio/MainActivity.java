package com.nexora.playvio;

import android.Manifest;
import android.app.Activity;
import android.app.PictureInPictureParams;
import android.content.*;
import android.content.pm.ActivityInfo;
import android.content.pm.PackageManager;
import android.content.res.Configuration;
import android.database.Cursor;
import android.graphics.Bitmap;
import android.graphics.Color;
import android.media.AudioManager;
import android.media.MediaMetadataRetriever;
import android.net.Uri;
import android.os.*;
import android.provider.MediaStore;
import android.provider.OpenableColumns;
import android.provider.Settings;
import android.util.Rational;
import android.util.Size;
import android.view.*;
import android.webkit.*;
import android.widget.FrameLayout;
import is.xyz.mpv.MPVLib;
import java.io.*;
import java.math.BigDecimal;
import java.net.HttpURLConnection;
import java.net.URL;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.concurrent.*;
import org.json.*;

/** One screen: mpv draws on a SurfaceView, the shared interface sits on top in a transparent WebView. */
public class MainActivity extends Activity implements SurfaceHolder.Callback, MPVLib.Sink {
    static volatile MainActivity me;
    static final String HOST = "plx.local";
    /** The video decoders of emulators before Android 11 hang, so software is used there. Phones use the chip. */
    static final String HW = Build.VERSION.SDK_INT < 30 && Build.HARDWARE.matches("ranchu|goldfish") ? "no" : "mediacodec,mediacodec-copy";
    private final Handler ui = new Handler(Looper.getMainLooper());
    private final ExecutorService io = Executors.newCachedThreadPool();
    private final ExecutorService play = Executors.newSingleThreadExecutor();
    private final ExecutorService surf = Executors.newSingleThreadExecutor();
    private final ExecutorService stills = Executors.newFixedThreadPool(3);
    private final Map<String, Uri> uris = new ConcurrentHashMap<>();
    private final Object life = new Object();
    private final CountDownLatch surfaceUp = new CountDownLatch(1);
    private SurfaceView video; private WebView web; private AudioManager am; private SharedPreferences db;
    private volatile boolean alive, jsReady, hasSurface, background = true, inPip, playing, audioOnly = true, loadedFlag;
    private volatile int vw, vh; private volatile String nowPath = ""; private String orientFor = ""; private int orient = ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED;
    private String pickId, pickKind; private JSONArray pending; private long lastTime; private boolean wasPip, jsPlayer;

    /* ---------- life ---------- */
    @Override public void onCreate(Bundle b) {
        super.onCreate(b); me = this; am = (AudioManager) getSystemService(AUDIO_SERVICE); db = getSharedPreferences("playvio", 0); setVolumeControlStream(AudioManager.STREAM_MUSIC);
        Window w = getWindow(); w.setStatusBarColor(0); w.setNavigationBarColor(0);
        if (Build.VERSION.SDK_INT >= 28) { WindowManager.LayoutParams p = w.getAttributes(); p.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES; w.setAttributes(p); }
        if (Build.VERSION.SDK_INT >= 29) { w.setNavigationBarContrastEnforced(false); }
        if (Build.VERSION.SDK_INT >= 30) w.setDecorFitsSystemWindows(false);
        FrameLayout root = new FrameLayout(this); root.setBackgroundColor(Color.BLACK);
        video = new SurfaceView(this); root.addView(video, new FrameLayout.LayoutParams(-1, -1));
        startMpv();
        web = new WebView(this); web.setBackgroundColor(0); web.setOverScrollMode(View.OVER_SCROLL_NEVER); web.setHapticFeedbackEnabled(false); root.addView(web, new FrameLayout.LayoutParams(-1, -1));
        setContentView(root); setupWeb(); bars(true);
        root.setOnApplyWindowInsetsListener((v, in) -> { insets(in); return in; });
        pending = fromIntent(getIntent());
        web.loadUrl("https://" + HOST + "/ui/index.html");
        registerNoisy(true);
    }
    @Override protected void onNewIntent(Intent i) { super.onNewIntent(i); setIntent(i); JSONArray a = fromIntent(i); if (a != null) { if (jsReady) emit("open", a); else pending = a; } }
    @Override protected void onStart() { super.onStart(); if (jsReady) emit("pip", false); }
    @Override protected void onStop() { super.onStop(); if (playing && (wasPip || !background)) set("pause", "yes"); wasPip = false; }
    @Override protected void onDestroy() {
        registerNoisy(false); jsReady = false; if (me == this) me = null; stopService(new Intent(this, PlayService.class));
        video.getHolder().removeCallback(this); surf.shutdown(); MPVLib.sink = null; Thread end = new Thread(() -> { synchronized (life) { alive = false; MPVLib.destroy(); } }); end.start(); try { end.join(2500); } catch (InterruptedException ignored) { }
        io.shutdownNow(); play.shutdownNow(); stills.shutdownNow(); web.destroy(); super.onDestroy();
    }
    @Override public void onBackPressed() { if (jsReady) emit("back"); else super.onBackPressed(); }
    @Override protected void onUserLeaveHint() { super.onUserLeaveHint(); if (playing && !audioOnly && jsPlayer) enterPip(); }
    @Override public void onPictureInPictureModeChanged(boolean on, Configuration c) { super.onPictureInPictureModeChanged(on, c); inPip = on; wasPip = on || !hasWindowFocus() && wasPip; if (on) wasPip = true; emit("pip", on); if (!on) ui.postDelayed(() -> wasPip = false, 800); }

    private void startMpv() {
        String dir = getFilesDir().getPath();
        copyAsset("cacert.pem", new File(dir, "cacert.pem")); new File(dir, "shaders").mkdirs();
        for (String s : new String[]{"sharp", "mirror", "warm", "mono"}) copyAsset("shaders/" + s + ".glsl", new File(dir, "shaders/" + s + ".glsl"));
        write(new File(dir, "fonts.conf"), "<fontconfig><dir>/system/fonts/</dir><dir>/product/fonts/</dir><cachedir>" + getCacheDir().getPath() + "</cachedir><alias><family>sans-serif</family><prefer><family>Roboto</family><family>Noto Sans</family></prefer></alias></fontconfig>");
        MPVLib.create(getApplicationContext());
        String[] o = {"config", "yes", "config-dir", dir, "gpu-shader-cache-dir", getCacheDir().getPath(), "icc-cache-dir", getCacheDir().getPath(), "profile", "fast", "vo", "gpu", "gpu-context", "android", "opengl-es", "yes",
            "hwdec", HW, "hwdec-codecs", "h264,hevc,mpeg4,mpeg2video,vp8,vp9,av1", "ao", "audiotrack,opensles", "audio-set-media-role", "yes", "tls-verify", "yes", "tls-ca-file", dir + "/cacert.pem",
            "input-default-bindings", "no", "demuxer-max-bytes", "67108864", "demuxer-max-back-bytes", "33554432", "volume-max", "200", "osd-level", "0", "keep-open", "yes", "sub-auto", "fuzzy", "sub-file-paths", "subs:subtitles:Subs:Subtitles",
            "save-position-on-quit", "no", "user-agent", "PLAYVIO", "network-timeout", "20", "ytdl", "no", "load-scripts", "no", "audio-display", "no"};
        for (int i = 0; i < o.length; i += 2) MPVLib.setOptionString(o[i], o[i + 1]);
        MPVLib.init(); MPVLib.setOptionString("force-window", "no"); MPVLib.setOptionString("idle", "yes");
        MPVLib.sink = this; alive = true; video.getHolder().addCallback(this);
        for (String p : new String[]{"time-pos", "duration", "volume", "speed", "demuxer-cache-time"}) MPVLib.observeProperty(p, 5);
        for (String p : new String[]{"pause", "mute", "paused-for-cache", "eof-reached"}) MPVLib.observeProperty(p, 3);
        for (String p : new String[]{"width", "height"}) MPVLib.observeProperty(p, 4);
        for (String p : new String[]{"track-list", "chapter-list", "aid", "sid"}) MPVLib.observeProperty(p, 1);
    }
    /* mpv can take a while to answer, so the interface thread never waits for it without a limit */
    @Override public void surfaceCreated(SurfaceHolder h) {
        Surface f = h.getSurface();
        try { surf.execute(() -> { synchronized (life) { if (alive && f.isValid()) { MPVLib.attachSurface(f); MPVLib.setOptionString("force-window", "yes"); MPVLib.setPropertyString("vo", "gpu"); hasSurface = true; } } surfaceUp.countDown(); }); } catch (RejectedExecutionException ignored) { }
    }
    @Override public void surfaceChanged(SurfaceHolder h, int f, int w, int hh) { try { surf.execute(() -> set("android-surface-size", w + "x" + hh)); } catch (RejectedExecutionException ignored) { } }
    @Override public void surfaceDestroyed(SurfaceHolder h) {
        hasSurface = false;
        try { surf.submit(() -> { synchronized (life) { if (!alive) return; MPVLib.setPropertyString("vo", "null"); MPVLib.setPropertyString("force-window", "no"); MPVLib.detachSurface(); } }).get(2, TimeUnit.SECONDS); } catch (Exception ignored) { }
    }

    void set(String k, String v) { if (Looper.myLooper() == Looper.getMainLooper()) { try { surf.execute(() -> set(k, v)); } catch (RejectedExecutionException ignored) { } return; } synchronized (life) { if (alive) MPVLib.setPropertyString(k, v); } }
    String get(String k) { synchronized (life) { return alive ? MPVLib.getPropertyString(k) : null; } }
    void cmd(String... a) { synchronized (life) { if (alive) MPVLib.command(a); } }

    /* ---------- mpv events ---------- */
    private final Runnable fail = () -> emit("failed", "The file could not be opened. It may be damaged, moved, or the link is offline.");
    @Override public void event(int id) {
        if (id == 6) { loadedFlag = false; ui.removeCallbacks(fail); }
        else if (id == 8) { loadedFlag = true; ui.removeCallbacks(fail); emit("loaded"); }
        else if (id == 7 && !loadedFlag && !nowPath.isEmpty()) ui.postDelayed(fail, 350);
    }
    @Override public void prop(String n, Object v) {
        if (n.equals("time-pos")) { long t = SystemClock.elapsedRealtime(); if (t - lastTime < 100) return; lastTime = t; }
        else if (n.equals("width") && v != null) vw = ((Number) v).intValue(); else if (n.equals("height") && v != null) vh = ((Number) v).intValue();
        emit("prop", n, v);
    }
    private static String js(Object v) { if (v == null) return "null"; if (v instanceof String) return JSONObject.quote((String) v).replace("\u2028", "\\u2028").replace("\u2029", "\\u2029"); if (v instanceof Double && (((Double) v).isNaN() || ((Double) v).isInfinite())) return "null"; return v.toString(); }
    void emit(String k, Object... a) { StringBuilder s = new StringBuilder("window.__e&&__e(").append(js(k)); for (Object o : a) s.append(',').append(js(o)); eval(s.append(')').toString()); }
    private void eval(String s) { ui.post(() -> { if (me == this) web.evaluateJavascript(s, null); }); }

    /* ---------- web layer ---------- */
    private void setupWeb() {
        WebSettings s = web.getSettings(); s.setJavaScriptEnabled(true); s.setDomStorageEnabled(false); s.setAllowFileAccess(false); s.setAllowContentAccess(false); s.setTextZoom(100); s.setMixedContentMode(WebSettings.MIXED_CONTENT_ALWAYS_ALLOW); s.setUserAgentString(s.getUserAgentString() + " PLAYVIO");
        web.addJavascriptInterface(new Bridge(), "Android");
        web.setWebViewClient(new WebViewClient() {
            @Override public boolean shouldOverrideUrlLoading(WebView v, WebResourceRequest r) { return true; }
            @Override public WebResourceResponse shouldInterceptRequest(WebView v, WebResourceRequest r) {
                Uri u = r.getUrl(); if (!HOST.equals(u.getHost())) return null; String p = u.getPath();
                if (p.startsWith("/still")) return new WebResourceResponse("image/jpeg", null, new Still(u.getQueryParameter("p")));
                try { String n = p.substring(1); if (n.contains("..") || !n.startsWith("ui/")) throw new IOException(); String m = n.endsWith(".js") ? "text/javascript" : n.endsWith(".css") ? "text/css" : n.endsWith(".woff2") ? "font/woff2" : "text/html"; return new WebResourceResponse(m, m.startsWith("font") ? null : "utf-8", getAssets().open(n)); }
                catch (IOException e) { return new WebResourceResponse("text/plain", "utf-8", 404, "Not Found", new HashMap<>(), new ByteArrayInputStream(new byte[0])); }
            }
            @Override public boolean onRenderProcessGone(WebView v, RenderProcessGoneDetail d) { recreate(); return true; }
        });
    }
    /** Makes the picture only when the WebView really reads it, off the interface thread. */
    private final class Still extends InputStream {
        final String path; final Future<byte[]> job; byte[] d; int i;
        Still(String p) { path = p; Future<byte[]> f = null; try { f = stills.submit(() -> still(path)); } catch (RejectedExecutionException ignored) { } job = f; }
        private void fill() { if (d == null) try { d = job == null ? new byte[0] : job.get(); } catch (Exception e) { d = new byte[0]; } }
        @Override public int read() { fill(); return i < d.length ? d[i++] & 255 : -1; }
        @Override public int read(byte[] b, int o, int n) { fill(); if (i >= d.length) return -1; n = Math.min(n, d.length - i); System.arraycopy(d, i, b, o, n); i += n; return n; }
    }
    private byte[] still(String p) {
        if (p == null) return new byte[0]; Uri u = p.startsWith("content://") ? Uri.parse(p) : uris.get(p); Bitmap b = null; boolean audio = u != null && u.toString().contains("/audio/");
        if (Build.VERSION.SDK_INT >= 29 && u != null) try { b = getContentResolver().loadThumbnail(u, new Size(audio ? 512 : 480, audio ? 512 : 270), null); } catch (Exception ignored) { }
        if (b == null) { MediaMetadataRetriever r = new MediaMetadataRetriever(); try { if (u != null) r.setDataSource(this, u); else r.setDataSource(p); byte[] art = r.getEmbeddedPicture(); if (art != null) return art; if (!audio) { String ds = r.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION); long us = ds == null ? 0 : Long.parseLong(ds) * 180; b = Build.VERSION.SDK_INT >= 27 ? r.getScaledFrameAtTime(us, MediaMetadataRetriever.OPTION_CLOSEST_SYNC, 480, 270) : r.getFrameAtTime(us); } } catch (Exception ignored) { } finally { try { r.release(); } catch (Exception ignored) { } } }
        if (b == null) return new byte[0]; ByteArrayOutputStream o = new ByteArrayOutputStream(); b.compress(Bitmap.CompressFormat.JPEG, 80, o); return o.toByteArray();
    }

    private final class Bridge {
        @JavascriptInterface public void post(int id, String name, String args) {
            ExecutorService ex = name.equals("cmd") || name.equals("set") || name.equals("get") || name.equals("shaders") ? play : io;
            try { ex.execute(() -> { try { Object r = handle(id, name, new JSONArray(args)); if (r != WAIT) reply(id, true, r); } catch (Throwable e) { reply(id, false, String.valueOf(e.getMessage())); } }); } catch (RejectedExecutionException ignored) { }
        }
    }
    private static final Object WAIT = new Object();
    private void reply(int id, boolean ok, Object v) { eval("window.__r&&__r(" + id + "," + ok + "," + js(v) + ")"); }
    private static String str(Object v) { if (v instanceof Boolean) return (Boolean) v ? "yes" : "no"; if (v instanceof Number) return new BigDecimal(v.toString()).toPlainString(); return String.valueOf(v); }

    private Object handle(int id, String n, JSONArray a) throws Exception {
        switch (n) {
            case "boot": { JSONObject o = new JSONObject(), d = new JSONObject(); for (String k : new String[]{"settings", "history", "favs", "playlists", "streams", "bookmarks", "intros"}) { String v = db.getString(k, null); if (v != null) d.put(k, new JSONTokener(v).nextValue()); }
                o.put("platform", "android").put("phone", true).put("version", getPackageManager().getPackageInfo(getPackageName(), 0).versionName).put("db", d).put("items", new JSONArray()).put("hwdec", HW).put("thumb", "https://" + HOST + "/still?p="); return o; }
            case "ready": jsReady = true; ui.post(() -> { getWindow().getDecorView().requestApplyInsets(); if (pending != null) { emit("open", pending); pending = null; } askAll(false); }); return null;
            case "save": db.edit().putString(a.getString(0), a.get(1).toString()).apply(); return null;
            case "library": return library();
            case "siblings": return new JSONArray();
            case "cmd": { JSONArray c = a.getJSONArray(0); String[] s = new String[c.length()]; for (int i = 0; i < s.length; i++) s[i] = str(c.get(i)); if (s[0].equals("loadfile")) { nowPath = s[1]; try { s[1] = resolve(s[1]); } catch (Exception e) { nowPath = ""; cmd("stop"); emit("failed", "This file could not be opened. It may have been moved or deleted."); return null; } if (hasWindowFocus() || !hasSurface) surfaceUp.await(3, TimeUnit.SECONDS); } else if (s[0].equals("stop")) nowPath = ""; cmd(s); return null; }
            case "set": set(a.getString(0), str(a.get(1))); return null;
            case "get": return get(a.getString(0));
            case "shaders": { JSONArray l = a.getJSONArray(0); cmd("change-list", "glsl-shaders", "clr", ""); for (int i = 0; i < l.length(); i++) if (l.getString(i).matches("[a-z]+")) cmd("change-list", "glsl-shaders", "append", getFilesDir() + "/shaders/" + l.getString(i) + ".glsl"); return null; }
            case "pick": pickId = String.valueOf(id); pickKind = a.getString(0); ui.post(this::pick); return WAIT;
            case "perm": ui.post(() -> askAll(true)); return null;
            case "readText": return read(new FileInputStream(a.getString(0)), 30_000_000);
            case "fetchText": { HttpURLConnection c = (HttpURLConnection) new URL(a.getString(0)).openConnection(); c.setConnectTimeout(15000); c.setReadTimeout(20000); c.setRequestProperty("User-Agent", "PLAYVIO"); if (c.getResponseCode() >= 400) throw new IOException("HTTP " + c.getResponseCode()); return read(c.getInputStream(), 30_000_000); }
            case "now": now(a.isNull(0) ? null : a.getJSONObject(0)); return null;
            case "screen": jsPlayer = a.getString(0).equals("player"); if (!jsPlayer) { ui.post(() -> { bars(true); orientFor = ""; setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED); }); } return null;
            case "bars": { boolean on = a.getBoolean(0); ui.post(() -> bars(on)); return null; }
            case "bright": { float v = (float) a.getDouble(0) / 100f; ui.post(() -> { WindowManager.LayoutParams p = getWindow().getAttributes(); p.screenBrightness = Math.max(.01f, Math.min(1f, v)); getWindow().setAttributes(p); }); return null; }
            case "sysvol": { int m = am.getStreamMaxVolume(AudioManager.STREAM_MUSIC), v = (int) Math.round(a.getDouble(0) / 100 * m); if (am.getStreamVolume(AudioManager.STREAM_MUSIC) != v) am.setStreamVolume(AudioManager.STREAM_MUSIC, v, 0); return null; }
            case "levels": { float b = getWindow().getAttributes().screenBrightness; if (b < 0) try { b = Settings.System.getInt(getContentResolver(), Settings.System.SCREEN_BRIGHTNESS) / 255f; } catch (Exception e) { b = .5f; } return new JSONObject().put("vol", 100.0 * am.getStreamVolume(AudioManager.STREAM_MUSIC) / am.getStreamMaxVolume(AudioManager.STREAM_MUSIC)).put("br", Math.min(100.0, b * 100.0)); }
            case "orient": { String v = a.getString(0); ui.post(() -> { if (v.equals("toggle")) { boolean land = getResources().getConfiguration().orientation == Configuration.ORIENTATION_LANDSCAPE; setRequestedOrientation(land ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT : ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE); } else setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED); }); return null; }
            case "pip": ui.post(this::enterPip); return null;
            case "bg": background = a.getBoolean(0); return null;
            case "shot": return shot();
            case "clip": { JSONObject o = a.getJSONObject(0); try { String f = Clip.save(this, o.getString("path"), o.getDouble("a"), o.getDouble("b"), o.optString("name", "Clip")); emit("clip", true, f); } catch (Throwable e) { emit("clip", false, ""); } return null; }
            case "policy": ui.post(() -> { try { startActivity(new Intent(Intent.ACTION_VIEW, Uri.parse("https://playvio.nexorallc.co/privacy"))); } catch (Exception e) { emit("toast", "No browser was found. Visit playvio.nexorallc.co/privacy"); } }); return null;
            case "share": { Uri u = a.getString(0).startsWith("content://") ? Uri.parse(a.getString(0)) : uris.get(a.getString(0)); if (u == null) throw new IOException("gone"); Intent i = new Intent(Intent.ACTION_SEND).setType(a.optString(1).equals("audio") ? "audio/*" : "video/*").putExtra(Intent.EXTRA_STREAM, u).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION); ui.post(() -> startActivity(Intent.createChooser(i, "Share"))); return null; }
            case "exit": ui.post(() -> { if (playing && background) moveTaskToBack(true); else finish(); }); return null;
            default: return null;
        }
    }

    /* ---------- library ---------- */
    private boolean can(String p) { return checkSelfPermission(p) == PackageManager.PERMISSION_GRANTED; }
    private String[] need() { List<String> l = new ArrayList<>(); if (Build.VERSION.SDK_INT >= 33) { l.add(Manifest.permission.READ_MEDIA_VIDEO); l.add(Manifest.permission.READ_MEDIA_AUDIO); l.add(Manifest.permission.POST_NOTIFICATIONS); } else { l.add(Manifest.permission.READ_EXTERNAL_STORAGE); if (Build.VERSION.SDK_INT <= 28) l.add(Manifest.permission.WRITE_EXTERNAL_STORAGE); } l.removeIf(this::can); return l.toArray(new String[0]); }
    private void askAll(boolean again) {
        String[] n = need(); boolean media = false; for (String s : n) if (s.contains("READ")) media = true;
        if (n.length == 0 || (!again && db.getBoolean("_asked", false))) return;
        if (again && media && db.getBoolean("_asked", false) && !shouldShowRequestPermissionRationale(n[0])) { startActivity(new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.fromParts("package", getPackageName(), null))); return; }
        db.edit().putBoolean("_asked", true).apply(); requestPermissions(n, 7);
    }
    @Override public void onRequestPermissionsResult(int c, String[] p, int[] r) { super.onRequestPermissionsResult(c, p, r); emit("granted"); }
    @Override protected void onResume() { super.onResume(); if (jsReady) emit("granted2"); }

    private JSONArray library() {
        JSONArray out = new JSONArray(); boolean v = Build.VERSION.SDK_INT >= 33 ? can(Manifest.permission.READ_MEDIA_VIDEO) || Build.VERSION.SDK_INT >= 34 && can("android.permission.READ_MEDIA_VISUAL_USER_SELECTED") : can(Manifest.permission.READ_EXTERNAL_STORAGE), au = Build.VERSION.SDK_INT >= 33 ? can(Manifest.permission.READ_MEDIA_AUDIO) : v;
        if (v) query(out, MediaStore.Video.Media.EXTERNAL_CONTENT_URI, new String[]{"_id", "_data", "_display_name", "_size", "date_modified", "duration", "width", "height"}, null, "video");
        if (au) query(out, MediaStore.Audio.Media.EXTERNAL_CONTENT_URI, new String[]{"_id", "_data", "_display_name", "_size", "date_modified", "duration", "artist", "album", "title"}, "is_music!=0", "audio");
        return out;
    }
    private void query(JSONArray out, Uri base, String[] cols, String where, String kind) {
        try (Cursor c = getContentResolver().query(base, cols, where, null, "date_modified DESC")) {
            while (c != null && c.moveToNext()) try {
                String p = c.getString(1); if (p == null) continue; File f = new File(p); uris.put(p, ContentUris.withAppendedId(base, c.getLong(0))); String name = c.getString(2);
                JSONObject o = new JSONObject().put("path", p).put("name", name == null ? f.getName() : name).put("dir", f.getParent()).put("size", c.getLong(3)).put("mtime", c.getLong(4) * 1000).put("dur", c.getLong(5) / 1000.0).put("kind", kind);
                if (kind.equals("video")) o.put("w", c.getInt(6)).put("h", c.getInt(7)); else { String ar = c.getString(6); if (ar != null && !ar.startsWith("<")) o.put("artist", ar); if (c.getString(7) != null) o.put("album", c.getString(7)); if (c.getString(8) != null) o.put("title", c.getString(8)); }
                out.put(o);
            } catch (JSONException ignored) { }
        } catch (Exception ignored) { }
    }

    /* ---------- opening ---------- */
    private void pick() {
        Intent i = new Intent(Intent.ACTION_OPEN_DOCUMENT).addCategory(Intent.CATEGORY_OPENABLE).putExtra(Intent.EXTRA_ALLOW_MULTIPLE, !"m3u".equals(pickKind));
        if ("media".equals(pickKind)) i.setType("*/*").putExtra(Intent.EXTRA_MIME_TYPES, new String[]{"video/*", "audio/*", "application/octet-stream", "application/ogg", "application/x-matroska", "application/vnd.rn-realmedia"}); else i.setType("*/*");
        try { startActivityForResult(i, 5); } catch (ActivityNotFoundException e) { reply(Integer.parseInt(pickId), false, "No file picker"); }
    }
    @Override protected void onActivityResult(int rq, int rs, Intent d) {
        super.onActivityResult(rq, rs, d); if (rq != 5 || pickId == null) return; int id = Integer.parseInt(pickId); pickId = null; if (rs != RESULT_OK || d == null) { reply(id, true, new JSONArray()); return; }
        List<Uri> l = new ArrayList<>(); if (d.getClipData() != null) for (int i = 0; i < d.getClipData().getItemCount(); i++) l.add(d.getClipData().getItemAt(i).getUri()); else if (d.getData() != null) l.add(d.getData());
        String kind = pickKind; io.execute(() -> { JSONArray o = new JSONArray(); for (Uri u : l) try { try { getContentResolver().takePersistableUriPermission(u, Intent.FLAG_GRANT_READ_URI_PERMISSION); } catch (Exception ignored) { } o.put(kind.equals("media") ? item(u) : local(u, kind)); } catch (Exception ignored) { } reply(id, true, o); });
    }
    private String nameOf(Uri u) { if ("content".equals(u.getScheme())) try (Cursor c = getContentResolver().query(u, new String[]{OpenableColumns.DISPLAY_NAME}, null, null, null)) { if (c != null && c.moveToFirst() && c.getString(0) != null) return c.getString(0); } catch (Exception ignored) { } String s = u.getLastPathSegment(); return s == null ? "Media" : s; }
    private JSONObject local(Uri u, String kind) throws Exception { String n = nameOf(u).replaceAll("[/\\\\]", "_"); File d = new File(getCacheDir(), "in"); d.mkdirs(); File f = new File(d, n); try (InputStream i = getContentResolver().openInputStream(u); OutputStream o = new FileOutputStream(f)) { copy(i, o); } return new JSONObject().put("path", f.getPath()).put("name", n).put("dir", "").put("kind", kind); }
    private JSONObject item(Uri u) throws JSONException {
        String n = nameOf(u), t = "content".equals(u.getScheme()) ? getContentResolver().getType(u) : null, low = n.toLowerCase(Locale.ROOT); boolean au = t != null && t.startsWith("audio") || low.matches(".*\\.(mp3|flac|wav|m4a|aac|ogg|opus|wma|ape|wv|aiff?|amr)$");
        String p = "file".equals(u.getScheme()) ? u.getPath() : u.toString(), s = u.getScheme();
        if (s != null && s.matches("https?|rtsp|rtmp|mms")) return new JSONObject().put("path", p).put("name", n).put("dir", "").put("kind", "stream");
        return new JSONObject().put("path", p).put("name", n).put("dir", "").put("kind", au ? "audio" : "video");
    }
    private JSONArray fromIntent(Intent i) {
        if (i == null || i.getAction() == null) return null; Uri u = null; if (Intent.ACTION_VIEW.equals(i.getAction())) u = i.getData(); else if (Intent.ACTION_SEND.equals(i.getAction())) { u = i.getParcelableExtra(Intent.EXTRA_STREAM); if (u == null && i.getStringExtra(Intent.EXTRA_TEXT) != null && i.getStringExtra(Intent.EXTRA_TEXT).trim().matches("(?i)(https?|rtsp|rtmp)://\\S+")) u = Uri.parse(i.getStringExtra(Intent.EXTRA_TEXT).trim()); }
        if (u == null) return null; i.setAction(null); try { return new JSONArray().put(item(u)); } catch (JSONException e) { return null; }
    }
    /** mpv opens paths and file descriptors, so content links become one or the other. */
    private String resolve(String p) throws IOException {
        if (!p.startsWith("content://")) return p; ParcelFileDescriptor f = getContentResolver().openFileDescriptor(Uri.parse(p), "r"); if (f == null) throw new IOException("closed"); int fd = f.detachFd();
        return "fdclose://" + fd;
    }

    /* ---------- system ---------- */
    private void now(JSONObject n) throws JSONException {
        boolean was = playing; playing = n != null && !n.optBoolean("pause"); audioOnly = n == null || n.optBoolean("audio"); if (n != null && vw == 0) { vw = n.optInt("w"); vh = n.optInt("h"); }
        PlayService.info = n; Intent i = new Intent(this, PlayService.class);
        ui.post(() -> {
            if (playing && !audioOnly) getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON); else getWindow().clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
            if (n == null) { stopService(i); orientFor = ""; setRequestedOrientation(ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED); return; }
            int w = n.optInt("w"), h = n.optInt("h"); String p = n.optString("path"); if (jsPlayer && !audioOnly && w > 0 && h > 0 && !p.equals(orientFor) && !inPip) { orientFor = p; setRequestedOrientation(w >= h ? ActivityInfo.SCREEN_ORIENTATION_SENSOR_LANDSCAPE : ActivityInfo.SCREEN_ORIENTATION_SENSOR_PORTRAIT); }
            PlayService s = PlayService.me; if (s != null) s.refresh(); else if (playing) try { startForegroundService(i); } catch (Exception ignored) { }
        });
    }
    private void enterPip() { if (!getPackageManager().hasSystemFeature(PackageManager.FEATURE_PICTURE_IN_PICTURE)) { emit("toast", "This Phone Has No Pop-Up Player"); return; } float r = vw > 0 && vh > 0 ? Math.max(.43f, Math.min(2.35f, vw / (float) vh)) : 16 / 9f; try { enterPictureInPictureMode(new PictureInPictureParams.Builder().setAspectRatio(new Rational(Math.round(r * 1000), 1000)).build()); } catch (Exception e) { emit("toast", "Allow Picture-In-Picture For PLAYVIO In Settings"); } }
    private void bars(boolean on) {
        if (Build.VERSION.SDK_INT >= 30) { WindowInsetsController c = getWindow().getInsetsController(); if (c == null) return; c.setSystemBarsBehavior(WindowInsetsController.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE); if (on) c.show(WindowInsets.Type.systemBars()); else c.hide(WindowInsets.Type.systemBars()); }
        else { int f = View.SYSTEM_UI_FLAG_LAYOUT_STABLE | View.SYSTEM_UI_FLAG_LAYOUT_FULLSCREEN | View.SYSTEM_UI_FLAG_LAYOUT_HIDE_NAVIGATION; if (!on) f |= View.SYSTEM_UI_FLAG_FULLSCREEN | View.SYSTEM_UI_FLAG_HIDE_NAVIGATION | View.SYSTEM_UI_FLAG_IMMERSIVE_STICKY; getWindow().getDecorView().setSystemUiVisibility(f); }
    }
    private void insets(WindowInsets in) {
        int t, b, l, r; if (Build.VERSION.SDK_INT >= 30) { android.graphics.Insets i = in.getInsetsIgnoringVisibility(WindowInsets.Type.systemBars() | WindowInsets.Type.displayCutout()); t = i.top; b = i.bottom; l = i.left; r = i.right; } else { t = in.getStableInsetTop(); b = in.getStableInsetBottom(); l = in.getStableInsetLeft(); r = in.getStableInsetRight(); }
        float d = getResources().getDisplayMetrics().density; emit("insets", Math.round(t / d), Math.round(b / d), Math.round(l / d), Math.round(r / d));
    }
    private final BroadcastReceiver noisy = new BroadcastReceiver() { @Override public void onReceive(Context c, Intent i) { if (playing) set("pause", "yes"); } };
    private void registerNoisy(boolean on) { try { if (on) registerReceiver(noisy, new IntentFilter(AudioManager.ACTION_AUDIO_BECOMING_NOISY)); else unregisterReceiver(noisy); } catch (Exception ignored) { } }

    private String shot() throws Exception {
        File f = new File(getCacheDir(), "shot.png"); f.delete(); cmd("screenshot-to-file", f.getPath(), "subtitles"); for (int i = 0; i < 20 && f.length() == 0; i++) Thread.sleep(100); if (f.length() == 0) throw new IOException("empty");
        export(this, f, "PLAYVIO " + new java.text.SimpleDateFormat("yyyy-MM-dd HH-mm-ss", Locale.US).format(new Date()) + ".png", "image/png", true); return "Pictures/PLAYVIO";
    }
    static void export(Context c, File f, String name, String mime, boolean pic) throws IOException {
        if (Build.VERSION.SDK_INT >= 29) { ContentValues v = new ContentValues(); v.put("_display_name", name); v.put("mime_type", mime); v.put("relative_path", (pic ? "Pictures" : "Movies") + "/PLAYVIO"); v.put("is_pending", 1); Uri u = c.getContentResolver().insert(pic ? MediaStore.Images.Media.EXTERNAL_CONTENT_URI : MediaStore.Video.Media.EXTERNAL_CONTENT_URI, v); if (u == null) throw new IOException("store"); try (InputStream i = new FileInputStream(f); OutputStream o = c.getContentResolver().openOutputStream(u)) { copy(i, o); } v.clear(); v.put("is_pending", 0); c.getContentResolver().update(u, v, null, null); }
        else { File d = new File(Environment.getExternalStoragePublicDirectory(pic ? Environment.DIRECTORY_PICTURES : Environment.DIRECTORY_MOVIES), "PLAYVIO"); d.mkdirs(); File t = new File(d, name); try (InputStream i = new FileInputStream(f); OutputStream o = new FileOutputStream(t)) { copy(i, o); } android.media.MediaScannerConnection.scanFile(c, new String[]{t.getPath()}, null, null); }
        f.delete();
    }
    static void copy(InputStream i, OutputStream o) throws IOException { byte[] b = new byte[65536]; int n; while ((n = i.read(b)) > 0) o.write(b, 0, n); }
    private static String read(InputStream i, int max) throws IOException { try (InputStream x = i) { ByteArrayOutputStream o = new ByteArrayOutputStream(); byte[] b = new byte[65536]; int n; while ((n = x.read(b)) > 0 && o.size() < max) o.write(b, 0, n); return new String(o.toByteArray(), StandardCharsets.UTF_8); } }
    private static void write(File f, String s) { try (OutputStream o = new FileOutputStream(f)) { o.write(s.getBytes(StandardCharsets.UTF_8)); } catch (IOException ignored) { } }
    private void copyAsset(String n, File f) { try (InputStream i = getAssets().open(n); OutputStream o = new FileOutputStream(f)) { copy(i, o); } catch (IOException ignored) { } }
}
