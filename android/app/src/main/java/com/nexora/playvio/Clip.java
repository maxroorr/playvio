package com.nexora.playvio;

import android.content.Context;
import android.media.*;
import android.net.Uri;
import java.io.*;
import java.nio.ByteBuffer;
import java.util.*;

/** Cuts a part out of a video without encoding it again, so it is quick and keeps full quality. */
final class Clip {
    static String save(Context c, String path, double a, double b, String name) throws Exception {
        MediaExtractor x = new MediaExtractor(); MediaMuxer m = null; File f = new File(c.getCacheDir(), "clip.mp4"); boolean ok = false;
        try {
            if (path.startsWith("content://")) x.setDataSource(c, Uri.parse(path), null); else x.setDataSource(path);
            m = new MediaMuxer(f.getPath(), MediaMuxer.OutputFormat.MUXER_OUTPUT_MPEG_4);
            Map<Integer, Integer> map = new HashMap<>(); boolean v = false, s = false; int size = 2 << 20;
            for (int i = 0; i < x.getTrackCount(); i++) {
                MediaFormat t = x.getTrackFormat(i); String mime = String.valueOf(t.getString(MediaFormat.KEY_MIME)); boolean vid = mime.startsWith("video/"), aud = mime.startsWith("audio/");
                if (vid && v || aud && s || !vid && !aud) continue;
                try {
                    int o = m.addTrack(t); map.put(i, o); x.selectTrack(i);
                    if (vid) { v = true; if (t.containsKey("rotation-degrees")) m.setOrientationHint(t.getInteger("rotation-degrees")); } else s = true;
                    if (t.containsKey(MediaFormat.KEY_MAX_INPUT_SIZE)) size = Math.max(size, t.getInteger(MediaFormat.KEY_MAX_INPUT_SIZE));
                } catch (Exception e) { if (vid) throw e; }
            }
            if (map.isEmpty()) throw new IOException("no tracks");
            x.seekTo((long) (a * 1e6), MediaExtractor.SEEK_TO_PREVIOUS_SYNC); m.start();
            ByteBuffer buf = ByteBuffer.allocate(size); MediaCodec.BufferInfo in = new MediaCodec.BufferInfo(); long zero = -1, end = (long) (b * 1e6);
            while (true) {
                int t = x.getSampleTrackIndex(); if (t < 0) break;
                long ts = x.getSampleTime(); if (ts > end) break;
                int n = x.readSampleData(buf, 0); if (n < 0) break;
                if (zero < 0) zero = ts;
                if (ts >= zero) { in.set(0, n, ts - zero, (x.getSampleFlags() & MediaExtractor.SAMPLE_FLAG_SYNC) != 0 ? MediaCodec.BUFFER_FLAG_KEY_FRAME : 0); m.writeSampleData(map.get(t), buf, in); }
                x.advance();
            }
            m.stop(); ok = true;
        } finally { x.release(); if (m != null) try { m.release(); } catch (Exception ignored) { } if (!ok) f.delete(); }
        MainActivity.export(c, f, name.replaceAll("[\\\\/:*?\"<>|]", " ").trim() + " " + System.currentTimeMillis() / 1000 % 100000 + ".mp4", "video/mp4", false);
        return "Movies/PLAYVIO";
    }
}
