package com.nexora.playvio;

import android.app.*;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.drawable.Icon;
import android.media.*;
import android.media.session.*;
import android.os.*;
import org.json.JSONObject;

/** Keeps sound going with the screen off, and draws the lock screen and headset controls. */
public class PlayService extends Service {
    static volatile PlayService me; static volatile JSONObject info;
    private MediaSession session; private AudioManager am; private AudioFocusRequest focus; private boolean has, resume; private String shown = "";

    @Override public IBinder onBind(Intent i) { return null; }
    @Override public void onCreate() {
        super.onCreate(); me = this; am = (AudioManager) getSystemService(AUDIO_SERVICE);
        getSystemService(NotificationManager.class).createNotificationChannel(new NotificationChannel("play", "Now Playing", NotificationManager.IMPORTANCE_LOW));
        session = new MediaSession(this, "PLAYVIO");
        session.setCallback(new MediaSession.Callback() {
            @Override public void onPlay() { send("play"); }
            @Override public void onPause() { send("pause"); }
            @Override public void onSkipToNext() { send("next"); }
            @Override public void onSkipToPrevious() { send("prev"); }
            @Override public void onStop() { send("stop"); }
            @Override public void onSeekTo(long p) { MainActivity a = MainActivity.me; if (a != null) a.emit("cmd", "seekto", p / 1000.0); }
        });
        session.setActive(true);
        focus = new AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_MOVIE).build()).setOnAudioFocusChangeListener(c -> {
            MainActivity a = MainActivity.me; if (a == null) return; boolean playing = info != null && !info.optBoolean("pause");
            if (c == AudioManager.AUDIOFOCUS_LOSS) { has = false; resume = false; if (playing) a.set("pause", "yes"); }
            else if (c == AudioManager.AUDIOFOCUS_LOSS_TRANSIENT) { if (playing) { resume = true; a.set("pause", "yes"); } }
            else if (c == AudioManager.AUDIOFOCUS_GAIN && resume) { resume = false; a.set("pause", "no"); }
        }).build();
    }
    @Override public int onStartCommand(Intent i, int f, int id) {
        if (i != null && i.getAction() != null) send(i.getAction());
        Notification n = note();
        if (Build.VERSION.SDK_INT >= 29) startForeground(1, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK); else startForeground(1, n);
        if (info == null) { stopForeground(true); stopSelf(); } else refresh();
        return START_NOT_STICKY;
    }
    @Override public void onTaskRemoved(Intent i) { MainActivity a = MainActivity.me; if (a != null) a.finish(); stopSelf(); }
    @Override public void onDestroy() { me = null; am.abandonAudioFocusRequest(focus); session.release(); super.onDestroy(); }
    private static void send(String c) { MainActivity a = MainActivity.me; if (a == null) return; if (c.equals("pause")) a.set("pause", "yes"); else if (c.equals("play")) a.set("pause", "no"); else a.emit("cmd", c); }

    void refresh() {
        JSONObject n = info; if (n == null) return; boolean p = !n.optBoolean("pause");
        if (p && !has) has = am.requestAudioFocus(focus) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED;
        long can = PlaybackState.ACTION_PLAY | PlaybackState.ACTION_PAUSE | PlaybackState.ACTION_PLAY_PAUSE | PlaybackState.ACTION_SKIP_TO_NEXT | PlaybackState.ACTION_SKIP_TO_PREVIOUS | PlaybackState.ACTION_SEEK_TO | PlaybackState.ACTION_STOP;
        session.setPlaybackState(new PlaybackState.Builder().setActions(can).setState(p ? PlaybackState.STATE_PLAYING : PlaybackState.STATE_PAUSED, (long) (n.optDouble("time", 0) * 1000), p ? 1f : 0f).build());
        String k = n.optString("title") + p + (int) n.optDouble("dur", 0); if (k.equals(shown)) return; shown = k;
        session.setMetadata(new MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, n.optString("title")).putString(MediaMetadata.METADATA_KEY_ARTIST, n.optString("sub")).putLong(MediaMetadata.METADATA_KEY_DURATION, (long) (n.optDouble("dur", 0) * 1000)).build());
        getSystemService(NotificationManager.class).notify(1, note());
    }
    private Notification.Action act(String a, int icon, String t) { return new Notification.Action.Builder(Icon.createWithResource(this, icon), t, PendingIntent.getService(this, a.hashCode(), new Intent(this, PlayService.class).setAction(a), PendingIntent.FLAG_IMMUTABLE)).build(); }
    private Notification note() {
        JSONObject n = info == null ? new JSONObject() : info; boolean p = !n.optBoolean("pause");
        return new Notification.Builder(this, "play").setSmallIcon(R.drawable.ic_note).setColor(0xFF1B1430).setContentTitle(n.optString("title", "PLAYVIO")).setContentText(n.optString("sub")).setOngoing(p).setShowWhen(false).setVisibility(Notification.VISIBILITY_PUBLIC)
            .setContentIntent(PendingIntent.getActivity(this, 0, new Intent(this, MainActivity.class).addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP), PendingIntent.FLAG_IMMUTABLE))
            .addAction(act("prev", R.drawable.ic_prev, "Previous")).addAction(p ? act("pause", R.drawable.ic_pause, "Pause") : act("play", R.drawable.ic_play, "Play")).addAction(act("next", R.drawable.ic_next, "Next"))
            .setStyle(new Notification.MediaStyle().setMediaSession(session.getSessionToken()).setShowActionsInCompactView(0, 1, 2)).build();
    }
}
