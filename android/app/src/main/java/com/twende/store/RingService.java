package com.twende.store;

import android.app.Notification;
import android.app.NotificationManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.Ringtone;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.VibrationEffect;
import android.os.Vibrator;

/**
 * Keeps an incoming call / new order ringing (sound + vibration) even when the phone is
 * sitting on the home screen, until it is answered, cancelled or times out.
 * It runs as a foreground service that owns the "incoming" notification.
 */
public class RingService extends Service {
    static final String ACTION_STOP = "com.twende.store.RING_STOP";
    static final String ACTION_STOP_ALL = "com.twende.store.RING_STOP_ALL";

    private static Notification pendingNotification;
    private static int pendingNotifId;
    private static String pendingTag = "";
    private static long pendingRingMs;
    private static int pendingToneRes;

    private MediaPlayer player;
    private Ringtone fallback;
    private Vibrator vibrator;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private String currentTag = "";

    /** Starts (or replaces) the ringing for one call/order. */
    static void start(Context ctx, String tag, int notifId, Notification n, long ringMs, int toneRes) {
        pendingNotification = n;
        pendingNotifId = notifId;
        pendingTag = tag;
        pendingRingMs = ringMs;
        pendingToneRes = toneRes;
        Intent i = new Intent(ctx, RingService.class);
        try {
            if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i); else ctx.startService(i);
        } catch (Exception e) {
            // Could not start the service: still show the notification so the user is told.
            NotificationManager nm = (NotificationManager) ctx.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) nm.notify(CallNotifier.NOTIF_TAG, notifId, n);
        }
    }

    static void stop(Context ctx, String tag) {
        if (tag == null || tag.isEmpty()) return;
        Intent i = new Intent(ctx, RingService.class).setAction(ACTION_STOP).putExtra("tag", tag);
        try { ctx.startService(i); } catch (Exception ignored) {}
    }

    static void stopAll(Context ctx) {
        Intent i = new Intent(ctx, RingService.class).setAction(ACTION_STOP_ALL);
        try { ctx.startService(i); } catch (Exception ignored) {}
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (ACTION_STOP_ALL.equals(action)) { shutdown(); return START_NOT_STICKY; }
        if (ACTION_STOP.equals(action)) {
            String tag = intent.getStringExtra("tag");
            if (tag != null && tag.equals(currentTag)) shutdown();
            else if (currentTag.isEmpty()) stopSelf();
            return START_NOT_STICKY;
        }
        if (pendingNotification == null) { stopSelf(); return START_NOT_STICKY; }

        try {
            if (Build.VERSION.SDK_INT >= 29) {
                int type = Build.VERSION.SDK_INT >= 29 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK : 0;
                startForeground(pendingNotifId, pendingNotification, type);
            } else {
                startForeground(pendingNotifId, pendingNotification);
            }
        } catch (Exception e) {
            stopSelf();
            return START_NOT_STICKY;
        }

        currentTag = pendingTag;
        stopSounds();
        ring(pendingToneRes);
        handler.removeCallbacksAndMessages(null);
        handler.postDelayed(new Runnable() { @Override public void run() { shutdown(); } }, pendingRingMs);
        return START_NOT_STICKY;
    }

    private void ring(int toneRes) {
        AudioManager am = (AudioManager) getSystemService(Context.AUDIO_SERVICE);
        int mode = am == null ? AudioManager.RINGER_MODE_NORMAL : am.getRingerMode();

        if (mode != AudioManager.RINGER_MODE_SILENT) {
            if (mode == AudioManager.RINGER_MODE_NORMAL) startSound(toneRes);
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
            if (vibrator != null && vibrator.hasVibrator()) {
                long[] pattern = new long[]{0, 800, 600, 800, 600};
                if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0));
                else vibrator.vibrate(pattern, 0);
            }
        }
    }

    private void startSound(int toneRes) {
        AudioAttributes attrs = new AudioAttributes.Builder()
            .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
            .build();
        try {
            Uri uri = toneRes != 0
                ? Uri.parse("android.resource://" + getPackageName() + "/" + toneRes)
                : RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
            player = new MediaPlayer();
            player.setAudioAttributes(attrs);
            player.setDataSource(this, uri);
            player.setLooping(true);
            player.prepare();
            player.start();
        } catch (Exception e) {
            releasePlayer();
            try {
                Uri ring = RingtoneManager.getDefaultUri(RingtoneManager.TYPE_RINGTONE);
                fallback = RingtoneManager.getRingtone(this, ring);
                if (fallback != null) {
                    fallback.setAudioAttributes(attrs);
                    if (Build.VERSION.SDK_INT >= 28) fallback.setLooping(true);
                    fallback.play();
                }
            } catch (Exception ignored) {}
        }
    }

    private void releasePlayer() {
        if (player != null) { try { player.stop(); } catch (Exception ignored) {} try { player.release(); } catch (Exception ignored) {} player = null; }
    }

    private void stopSounds() {
        releasePlayer();
        if (fallback != null) { try { fallback.stop(); } catch (Exception ignored) {} fallback = null; }
        if (vibrator != null) { try { vibrator.cancel(); } catch (Exception ignored) {} }
    }

    private void shutdown() {
        handler.removeCallbacksAndMessages(null);
        stopSounds();
        try { stopForeground(true); } catch (Exception ignored) {}
        NotificationManager nm = (NotificationManager) getSystemService(Context.NOTIFICATION_SERVICE);
        if (nm != null && pendingNotifId != 0) nm.cancel(CallNotifier.NOTIF_TAG, pendingNotifId);
        currentTag = "";
        stopSelf();
    }

    @Override public void onDestroy() { handler.removeCallbacksAndMessages(null); stopSounds(); super.onDestroy(); }
    @Override public IBinder onBind(Intent intent) { return null; }
}
