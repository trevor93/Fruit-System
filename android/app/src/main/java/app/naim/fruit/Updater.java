package app.naim.fruit;

import android.app.Activity;
import android.app.PendingIntent;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInstaller;
import android.net.Uri;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.provider.Settings;
import android.widget.Toast;

import java.io.InputStream;
import java.io.OutputStream;
import java.net.HttpURLConnection;
import java.net.URL;

/**
 * The app's own Update button: open the app, tap Update, and the new version is in. Nothing is uninstalled.
 *
 * The page finds a newer version on the app's own site and calls window.naimAndroid.update(url). This downloads that
 * APK (only from the app's own site, checked by MainActivity) and hands it to Android's package installer as an update
 * of this app: Android shows its own "Update this app?" screen, and once Update is tapped the new version replaces the
 * old one with all its data and sign-in kept. Android only accepts it when it is signed with the same key, so no other
 * APK can take this app's place. The first time, Android asks once to allow installs from this app.
 */
public class Updater extends BroadcastReceiver {
    static final String DONE = "app.naim.fruit.UPDATE_STATUS";
    private static volatile boolean busy;

    static void start(Activity a, String url) {
        if (busy) return;
        if (Build.VERSION.SDK_INT >= 26 && !a.getPackageManager().canRequestPackageInstalls()) {
            // Android asks once: "Allow from this source". Back here, Update is tapped again.
            toast(a, a.getString(R.string.update_allow));
            try {
                a.startActivity(new Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:" + a.getPackageName())));
            } catch (RuntimeException ignored) {
            }
            return;
        }
        busy = true;
        Context c = a.getApplicationContext();
        toast(c, c.getString(R.string.update_downloading));
        new Thread(() -> {
            try {
                install(c, url);
            } catch (Exception e) {
                busy = false;
                toast(c, c.getString(R.string.update_failed));
            }
        }, "naim-update").start();
    }

    private static void install(Context c, String url) throws Exception {
        PackageInstaller pi = c.getPackageManager().getPackageInstaller();
        PackageInstaller.SessionParams params = new PackageInstaller.SessionParams(PackageInstaller.SessionParams.MODE_FULL_INSTALL);
        params.setAppPackageName(c.getPackageName());          // an update of this app only
        if (Build.VERSION.SDK_INT >= 31) params.setRequireUserAction(PackageInstaller.SessionParams.USER_ACTION_REQUIRED);
        int id = pi.createSession(params);
        try (PackageInstaller.Session s = pi.openSession(id)) {
            HttpURLConnection http = (HttpURLConnection) new URL(url).openConnection();
            http.setConnectTimeout(20_000);
            http.setReadTimeout(60_000);
            http.setInstanceFollowRedirects(false);              // the app's own site only, no hops elsewhere
            if (http.getResponseCode() != 200) throw new IllegalStateException("HTTP " + http.getResponseCode());
            long size = http.getContentLengthLong();
            try (InputStream in = http.getInputStream(); OutputStream out = s.openWrite("update.apk", 0, size > 0 ? size : -1)) {
                byte[] buf = new byte[64 * 1024];
                long total = 0;
                for (int n; (n = in.read(buf)) > 0; ) {
                    out.write(buf, 0, n);
                    total += n;
                }
                if (total < 100_000) throw new IllegalStateException("too small");
                s.fsync(out);
            } finally {
                http.disconnect();
            }
            Intent back = new Intent(c, Updater.class).setAction(DONE);
            int flags = PendingIntent.FLAG_UPDATE_CURRENT | (Build.VERSION.SDK_INT >= 31 ? PendingIntent.FLAG_MUTABLE : 0);
            s.commit(PendingIntent.getBroadcast(c, id, back, flags).getIntentSender());
        } catch (Exception e) {
            try { pi.abandonSession(id); } catch (Exception ignored) { }
            throw e;
        }
    }

    /** Android's answers: show its Update screen, or say it did not work. */
    @Override
    public void onReceive(Context c, Intent intent) {
        if (!DONE.equals(intent.getAction())) return;
        int status = intent.getIntExtra(PackageInstaller.EXTRA_STATUS, PackageInstaller.STATUS_FAILURE);
        if (status == PackageInstaller.STATUS_PENDING_USER_ACTION) {
            Intent confirm = intent.getParcelableExtra(Intent.EXTRA_INTENT);
            if (confirm != null) {
                confirm.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
                try {
                    c.startActivity(confirm);
                    return;
                } catch (RuntimeException ignored) {
                }
            }
        }
        busy = false;
        if (status != PackageInstaller.STATUS_SUCCESS && status != PackageInstaller.STATUS_FAILURE_ABORTED)
            toast(c, c.getString(R.string.update_failed));       // cancelled: nothing to say
    }

    private static void toast(Context c, String text) {
        new Handler(Looper.getMainLooper()).post(() -> Toast.makeText(c, text, Toast.LENGTH_LONG).show());
    }
}
