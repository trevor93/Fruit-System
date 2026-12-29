package app.naim.fruit;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;

/** An alarm armed by Alarms: the notification, with the app's own sound, whether or not the app is open. */
public class AlarmReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context c, Intent intent) {
        if (Alarms.CLOCK.equals(intent.getAction())) {
            // a real alarm: the loop rings in a foreground service until it is answered (an exact alarm may start one)
            Intent ring = new Intent(c, AlarmService.class).setAction(AlarmService.RING);
            if (intent.getExtras() != null) ring.putExtras(intent.getExtras());
            androidx.core.content.ContextCompat.startForegroundService(c, ring);
            return;
        }
        if (!"app.naim.fruit.ALARM".equals(intent.getAction())) return;
        Notify.ensureChannels(c);
        Uri base = Uri.parse(BuildConfig.APP_URL);
        Uri open = base;
        String url = intent.getStringExtra("url");      // the page it is about, on the app's own site only
        if (url != null && !url.isEmpty()) {
            try {
                Uri u = Uri.parse(java.net.URI.create(BuildConfig.APP_URL).resolve(url).toString());
                if (base.getHost() != null && base.getHost().equalsIgnoreCase(u.getHost())) open = u;
            } catch (Exception ignored) {
            }
        }
        String title = intent.getStringExtra("title");
        Notify.show(c, title == null ? c.getString(R.string.app_name) : title, intent.getStringExtra("body"),
                intent.getStringExtra("tag"), open, intent.getBooleanExtra("urgent", true));
    }
}
