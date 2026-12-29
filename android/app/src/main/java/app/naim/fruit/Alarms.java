package app.naim.fruit;

import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.os.Build;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * The calendar's alarms, kept on the phone itself so they ring with the app closed and no internet. The page hands over the
 * coming weeks each time it opens or something is booked; they are stored and armed as exact alarm clocks (the alarm icon
 * shows in the status bar). Armed again when the process starts (App) and after a reboot, an update or a clock change.
 */
final class Alarms {
    static final String PREFS = "alarms";
    static final int MAX = 120;                 // request codes 0..MAX-1
    // An item with alarm: true rings AlarmService's loop until it is answered; the others are plain notifications.
    static final String CLOCK = "app.naim.fruit.CLOCK";
    static final int CLOCK_BASE = 1000;         // request codes CLOCK_BASE..CLOCK_BASE+MAX-1

    private Alarms() {
    }

    /** items: [{at: epoch ms, title, body, tag, urgent}] — replaces every alarm armed before. */
    static synchronized void replace(Context c, JSONArray items) {
        c.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString("items", items.toString()).apply();
        rearm(c);
    }

    static synchronized void rearm(Context c) {
        AlarmManager am = c.getSystemService(AlarmManager.class);
        if (am == null) return;
        for (int i = 0; i < MAX; i++) am.cancel(pending(c, i, null));
        for (int i = 0; i < MAX; i++) am.cancel(clock(c, CLOCK_BASE + i, null));
        int clocks = 0;
        SharedPreferences p = c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
        JSONArray items;
        try { items = new JSONArray(p.getString("items", "[]")); } catch (Exception e) { return; }
        long now = System.currentTimeMillis();
        int code = 0;
        for (int i = 0; i < items.length() && code < MAX; i++) {
            JSONObject it = items.optJSONObject(i);
            if (it == null) continue;
            long at = it.optLong("at", 0);
            if (at <= now) continue;
            if (it.optBoolean("alarm", false)) {
                if (clocks >= MAX) continue;
                PendingIntent ring = clock(c, CLOCK_BASE + clocks++, it);
                try {
                    PendingIntent show = PendingIntent.getActivity(c, CLOCK_BASE - 1, new Intent(c, MainActivity.class), PendingIntent.FLAG_IMMUTABLE);
                    am.setAlarmClock(new AlarmManager.AlarmClockInfo(at, show), ring);
                } catch (SecurityException e) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, ring);   // exact alarms withdrawn: a little later
                }
                continue;
            }
            PendingIntent pi = pending(c, code++, it);
            try {
                if (Build.VERSION.SDK_INT >= 31 && !am.canScheduleExactAlarms()) {
                    am.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);   // permission withdrawn: still rings, a little later
                } else if (Build.VERSION.SDK_INT >= 23) {
                    am.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, at, pi);
                } else {
                    am.setExact(AlarmManager.RTC_WAKEUP, at, pi);
                }
            } catch (SecurityException e) {
                am.set(AlarmManager.RTC_WAKEUP, at, pi);
            }
        }
    }

    private static PendingIntent pending(Context c, int code, JSONObject it) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction("app.naim.fruit.ALARM");
        if (it != null) {
            i.putExtra("title", it.optString("title", c.getString(R.string.app_name)))
             .putExtra("body", it.optString("body", ""))
             .putExtra("tag", it.optString("tag", ""))
             .putExtra("url", it.optString("url", it.optString("link", "")))
             .putExtra("urgent", it.optBoolean("urgent", true));
        }
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }

    /** A real alarm: AlarmReceiver starts AlarmService with the event's words, sound and page. */
    static PendingIntent clock(Context c, int code, JSONObject it) {
        Intent i = new Intent(c, AlarmReceiver.class).setAction(CLOCK);
        if (it != null) {
            i.putExtra("title", it.optString("title", c.getString(R.string.app_name)))
             .putExtra("body", it.optString("body", ""))
             .putExtra("tag", it.optString("tag", ""))
             .putExtra("got", it.optString("got", ""))
             .putExtra("sound", it.optString("sound", ""))     // the alarm's own sound (res/raw/alarm_<sound>), else the app's
             .putExtra("link", it.optString("link", ""));      // the calendar day that Done opens and ticks off
        }
        return PendingIntent.getBroadcast(c, code, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
    }
}
