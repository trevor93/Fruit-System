package app.naim.fruit;

import android.app.AlarmManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.graphics.BitmapFactory;
import android.media.AudioAttributes;
import android.media.AudioManager;
import android.media.MediaPlayer;
import android.media.audiofx.LoudnessEnhancer;
import android.media.RingtoneManager;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;
import android.os.VibrationEffect;
import android.os.Vibrator;
import android.os.VibratorManager;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * A ringing alarm. It plays the sound picked for the event (res/raw/alarm_*, on the alarm volume, so it rings with the phone
 * on silent) on a loop that rises to full in a few seconds, buzzes, keeps the phone awake and opens AlarmActivity over the
 * lock screen. It rings until it is answered; after ten minutes it goes quiet and leaves a "not answered" notification, as
 * the phone's own clock does. A second alarm while one rings takes its place.
 */
public class AlarmService extends Service {
    static final String CHANNEL = "alarm_clock";
    static final String RING = "app.naim.fruit.RING";
    static final String STOP = "app.naim.fruit.STOP";
    static final String SNOOZE = "app.naim.fruit.SNOOZE";
    static final String DONE = "app.naim.fruit.ALARM_DONE";      // the alarm screen closes when it hears this
    static final int NOTE = 7301;                           // the ringing alarm's notification
    static final int MISSED = 7302;                         // "not answered" / "snoozed"
    static final long SILENCE_AFTER = 10 * 60_000L;         // quiet after ten minutes, like the phone's own clock
    static final long SNOOZE_FOR = 10 * 60_000L;
    static final int SNOOZE_CODE = 4000;                    // AlarmManager request code of a snoozed alarm

    private MediaPlayer player;
    private Vibrator vibrator;
    private PowerManager.WakeLock wake;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private Intent current;                                 // the alarm ringing now, with its words
    private float volume = START;
    // While it rings the alarm volume is turned to full (and put back after), and an enhancer adds about 9 dB:
    // a kitchen is loud.
    static final float START = 0.6f, STEP = 0.1f;
    static final int BOOST_MB = 900;
    private LoudnessEnhancer boost;
    private int alarmVolumeBefore = -1;

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        String action = intent == null ? null : intent.getAction();
        if (STOP.equals(action)) {
            quiet();
            close();
            return START_NOT_STICKY;
        }
        if (SNOOZE.equals(action)) {
            Intent what = current != null ? current : intent;
            quiet();
            snooze(this, what);
            close();
            return START_NOT_STICKY;
        }
        if (!RING.equals(action) || intent == null) {     // nothing to ring (a restart with no intent)
            stopSelf();
            return START_NOT_STICKY;
        }
        quiet();                                            // a second alarm takes the place of the first
        current = new Intent(intent);
        ensureChannel(this);
        Notification n = ringing(this, current);
        try {
            if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE, n, ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK);
            else startForeground(NOTE, n);
        } catch (RuntimeException e) {                      // not allowed to run in front: ring from the notification
            try { NotificationManagerCompat.from(this).notify(NOTE, n); } catch (SecurityException ignored) { }
        }
        // a notification from the open page for the same moment stays quiet: it is ringing here
        Notify.firstTime(this, current.getStringExtra("tag"), current.getStringExtra("title"), current.getStringExtra("body"));
        PowerManager pm = getSystemService(PowerManager.class);
        if (pm != null) {
            wake = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "app.naim.fruit:alarm");
            wake.acquire(SILENCE_AFTER + 60_000L);
        }
        play();
        vibrate();
        handler.postDelayed(this::unanswered, SILENCE_AFTER);
        return START_NOT_STICKY;
    }

    @Override
    public void onDestroy() {
        quiet();
        super.onDestroy();
    }

    /** The alarm sound on a loop, on the alarm stream, rising to full. The phone's own alarm sound if ours is missing. */
    private void play() {
        volume = START;
        loudOn();
        Uri sound = soundUri(this, current);
        for (Uri u : new Uri[]{sound, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM)}) {
            if (u == null) continue;
            try {
                MediaPlayer p = new MediaPlayer();
                p.setAudioAttributes(new AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ALARM)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build());
                p.setDataSource(this, u);
                p.setLooping(true);
                p.setVolume(volume, volume);
                p.prepare();
                try {
                    boost = new LoudnessEnhancer(p.getAudioSessionId());
                    boost.setTargetGain(BOOST_MB);
                    boost.setEnabled(true);
                } catch (Throwable e) {
                    boost = null;                               // no enhancer on this phone: full alarm volume still
                }
                p.start();
                player = p;
                handler.postDelayed(rise, 1000);
                return;
            } catch (Exception ignored) {
            }
        }
    }

    private final Runnable rise = new Runnable() {
        @Override
        public void run() {
            if (player == null) return;
            volume = Math.min(1f, volume + STEP);
            try { player.setVolume(volume, volume); } catch (Exception ignored) { }
            if (volume < 1f) handler.postDelayed(this, 1000);
        }
    };

    private void vibrate() {
        if (Build.VERSION.SDK_INT >= 31) {
            VibratorManager vm = getSystemService(VibratorManager.class);
            vibrator = vm == null ? null : vm.getDefaultVibrator();
        } else {
            vibrator = (Vibrator) getSystemService(Context.VIBRATOR_SERVICE);
        }
        if (vibrator == null || !vibrator.hasVibrator()) return;
        long[] pattern = {0, 700, 500, 700, 1400};
        AudioAttributes aa = new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build();
        try {
            if (Build.VERSION.SDK_INT >= 26) vibrator.vibrate(VibrationEffect.createWaveform(pattern, 0), aa);
            else vibrator.vibrate(pattern, 0, aa);
        } catch (Exception ignored) {
        }
    }

    /** Ten minutes and no answer: quiet, and a notification that says so (tap it to open the calendar). */
    private void unanswered() {
        Intent what = current;
        quiet();
        if (what != null) {
            NotificationCompat.Builder b = base(this, what)
                    .setContentTitle(getString(R.string.alarm_missed) + ": " + nz(what.getStringExtra("title")))
                    .setContentText(getString(R.string.alarm_missed_body))
                    .setContentIntent(screen(this, what, "brief", 5))
                    .setAutoCancel(true);
            try { NotificationManagerCompat.from(this).notify(MISSED, b.build()); } catch (SecurityException ignored) { }
        }
        close();
    }

    /** Everything stops: the sound, the buzz, the wake lock, the ringing notification. */
    private void quiet() {
        handler.removeCallbacksAndMessages(null);
        if (player != null) {
            try { player.stop(); } catch (Exception ignored) { }
            player.release();
            player = null;
        }
        if (vibrator != null) {
            vibrator.cancel();
            vibrator = null;
        }
        if (boost != null) {
            try { boost.release(); } catch (Throwable ignored) { }
            boost = null;
        }
        loudOff();
        if (wake != null && wake.isHeld()) wake.release();
        wake = null;
        current = null;
        if (Build.VERSION.SDK_INT >= 24) stopForeground(STOP_FOREGROUND_REMOVE);
        NotificationManagerCompat.from(this).cancel(NOTE);
    }

    /** The phone's alarm volume to full while it rings (the level it had is kept, and put back by loudOff). */
    private void loudOn() {
        AudioManager am = getSystemService(AudioManager.class);
        if (am == null) return;
        try {
            int max = am.getStreamMaxVolume(AudioManager.STREAM_ALARM);
            int now = am.getStreamVolume(AudioManager.STREAM_ALARM);
            if (alarmVolumeBefore < 0) alarmVolumeBefore = now;
            if (now < max) am.setStreamVolume(AudioManager.STREAM_ALARM, max, 0);
        } catch (RuntimeException ignored) {                // Do Not Disturb rules may refuse it: it rings at the phone's own level
        }
    }

    private void loudOff() {
        if (alarmVolumeBefore < 0) return;
        AudioManager am = getSystemService(AudioManager.class);
        try {
            if (am != null) am.setStreamVolume(AudioManager.STREAM_ALARM, alarmVolumeBefore, 0);
        } catch (RuntimeException ignored) {
        }
        alarmVolumeBefore = -1;
    }

    private void close() {
        sendBroadcast(new Intent(DONE).setPackage(getPackageName()));
        stopSelf();
    }

    /** It rings again in ten minutes, as an alarm clock of its own. */
    static void snooze(Context c, Intent what) {
        if (what == null) return;
        long at = System.currentTimeMillis() + SNOOZE_FOR;
        Intent again = new Intent(c, AlarmReceiver.class).setAction(Alarms.CLOCK);
        if (what.getExtras() != null) again.putExtras(what.getExtras());
        PendingIntent ring = PendingIntent.getBroadcast(c, SNOOZE_CODE, again, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am != null) {
            try {
                PendingIntent show = PendingIntent.getActivity(c, SNOOZE_CODE, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
                am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, show), ring);
            } catch (SecurityException e) {
                am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring);
            }
        }
        String when = new java.text.SimpleDateFormat("HH:mm", java.util.Locale.US).format(new java.util.Date(at));
        NotificationCompat.Builder b = base(c, what)
                .setContentTitle(nz(what.getStringExtra("title")))
                .setContentText(c.getString(R.string.alarm_snoozed, when))
                .setContentIntent(screen(c, what, "brief", 6))
                .setAutoCancel(true);
        try { NotificationManagerCompat.from(c).notify(MISSED, b.build()); } catch (SecurityException ignored) { }
    }

    static void ensureChannel(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationChannel ch = new NotificationChannel(CHANNEL, c.getString(R.string.alarm_channel), NotificationManager.IMPORTANCE_HIGH);
        ch.setDescription(c.getString(R.string.alarm_channel_about));
        ch.setSound(null, null);                           // the service plays the alarm itself, on a loop
        ch.enableVibration(false);                         // and buzzes itself
        ch.setLockscreenVisibility(Notification.VISIBILITY_PUBLIC);
        ch.setBypassDnd(true);
        c.getSystemService(NotificationManager.class).createNotificationChannel(ch);
    }

    /** The alarm's own sound (res/raw/alarm_<sound>, chosen on the page), else the app's alarm sound. */
    static Uri soundUri(Context c, Intent what) {
        String pick = what == null ? null : what.getStringExtra("sound");
        int id = 0;
        if (pick != null && pick.matches("[a-z0-9_]{1,40}")) id = c.getResources().getIdentifier("alarm_" + pick, "raw", c.getPackageName());
        if (id == 0) id = c.getResources().getIdentifier("alarm_soko_bell", "raw", c.getPackageName());
        return id == 0 ? null : Uri.parse("android.resource://" + c.getPackageName() + "/" + id);
    }

    private static String nz(String s) {
        return s == null ? "" : s;
    }

    private static NotificationCompat.Builder base(Context c, Intent what) {
        return new NotificationCompat.Builder(c, CHANNEL)
                .setSmallIcon(R.drawable.ic_stat_notify)
                .setColor(ContextCompat.getColor(c, R.color.app_accent))
                .setLargeIcon(BitmapFactory.decodeResource(c.getResources(), R.drawable.emblem))
                .setCategory(NotificationCompat.CATEGORY_ALARM)
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
                .setSilent(true);
    }

    /** The alarm screen, for this alarm; with an answer ("got", "brief") it answers at once and opens the calendar. */
    static PendingIntent screen(Context c, Intent what, String answer, int code) {
        Intent i = new Intent(c, AlarmActivity.class).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_NO_USER_ACTION);
        if (what.getExtras() != null) i.putExtras(what.getExtras());
        if (answer != null) i.putExtra("answer", answer);
        return PendingIntent.getActivity(c, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    private static PendingIntent command(Context c, String action, int code) {
        return PendingIntent.getService(c, code, new Intent(c, AlarmService.class).setAction(action),
                PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** The ringing alarm's notification: full screen over the lock screen, Stop and Snooze on it, the screen on a tap. */
    static Notification ringing(Context c, Intent what) {
        String title = nz(what.getStringExtra("title")), body = nz(what.getStringExtra("body"));
        PendingIntent full = screen(c, what, null, 1);
        return base(c, what)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_MAX)
                .setOngoing(true)
                .setAutoCancel(false)
                .setFullScreenIntent(full, true)
                .setContentIntent(full)
                .addAction(0, c.getString(R.string.alarm_stop), command(c, STOP, 2))
                .addAction(0, c.getString(R.string.alarm_snooze), command(c, SNOOZE, 3))
                .build();
    }
}
