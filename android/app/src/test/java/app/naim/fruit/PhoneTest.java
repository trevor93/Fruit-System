package app.naim.fruit;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertNotEquals;
import static org.junit.Assert.assertNotNull;
import static org.junit.Assert.assertNull;
import static org.junit.Assert.assertTrue;

import android.Manifest;
import android.app.AlarmManager;
import android.app.Application;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.content.Context;
import android.content.Intent;
import android.content.pm.PackageInfo;
import android.content.pm.PackageManager;
import android.net.Uri;

import androidx.test.core.app.ApplicationProvider;

import org.json.JSONArray;
import org.json.JSONObject;
import org.junit.Before;
import org.junit.Test;
import org.junit.runner.RunWith;
import org.robolectric.RobolectricTestRunner;
import org.robolectric.Shadows;
import org.robolectric.annotation.Config;
import org.robolectric.shadows.ShadowAlarmManager;

import java.util.Arrays;
import java.util.List;

/** The app's own classes on Android's framework, without a phone: notifications, alarms, a reboot, and what it may ask for. */
@RunWith(RobolectricTestRunner.class)
@Config(sdk = 34)
public class PhoneTest {
    private Application app;
    private NotificationManager notes;
    private ShadowAlarmManager clock;

    @Before
    public void phone() {
        app = ApplicationProvider.getApplicationContext();
        Shadows.shadowOf(app).grantPermissions(Manifest.permission.POST_NOTIFICATIONS);
        notes = app.getSystemService(NotificationManager.class);
        clock = Shadows.shadowOf((AlarmManager) app.getSystemService(Context.ALARM_SERVICE));
    }

    private static JSONObject item(long at, boolean alarm, String title, String sound, String link) throws Exception {
        return new JSONObject().put("at", at).put("title", title).put("body", "every Monday").put("tag", title).put("urgent", alarm).put("alarm", alarm).put("sound", sound).put("got", "Done").put("link", link);
    }

    @Test
    public void aNotificationCarriesTheBasketInTheStatusBarAndTheLogoBesideIt() {
        Notify.show(app, "KSh 200 from Grace", "What did they buy?", "pay:1", Uri.parse("https://beth-water-system.netlify.app/?ask=1"), true);
        Notification n = Shadows.shadowOf(notes).getAllNotifications().get(0);
        assertEquals(R.drawable.ic_stat_notify, n.getSmallIcon().getResId());
        assertNotNull(n.getLargeIcon());
        assertEquals(app.getColor(R.color.app_accent), n.color);
        assertEquals("KSh 200 from Grace", n.extras.getString(Notification.EXTRA_TITLE));
        Intent open = Shadows.shadowOf(n.contentIntent).getSavedIntent();
        assertEquals("https://beth-water-system.netlify.app/?ask=1", open.getDataString());
    }

    @Test
    public void theAppRingsWithItsOwnSound() {
        NotificationChannel c = notes.getNotificationChannel(Notify.URGENT);
        assertEquals("urgent_fruit_ring", c.getId());
        assertTrue(c.getSound().toString().endsWith("/" + R.raw.fruit_ring));
        assertEquals(NotificationManager.IMPORTANCE_HIGH, c.getImportance());
    }

    @Test
    public void theSameAlertIsShownOnce() {
        for (int i = 0; i < 3; i++) Notify.show(app, "Close the day", "Count the box", "day-1", Uri.parse(BuildConfig.APP_URL), false);
        assertEquals(1, Shadows.shadowOf(notes).getAllNotifications().size());
    }

    @Test
    public void anAlarmIsSetAsTheClocksOwnAndAReminderAsANotification() throws Exception {
        long now = System.currentTimeMillis();
        Alarms.replace(app, new JSONArray().put(item(now + 60_000, true, "05:30 · Buy ice", "basket_drum", "/?event=1&day=2026-12-28&done=1")).put(item(now + 120_000, false, "What must sell today", "", "/?go=stoo")).put(item(now - 5_000, true, "gone", "", "/")));
        List<ShadowAlarmManager.ScheduledAlarm> set = clock.getScheduledAlarms();
        assertEquals(2, set.size());
        ShadowAlarmManager.ScheduledAlarm ring = set.stream().filter(a -> a.getAlarmClockInfo() != null).findFirst().get();
        assertEquals(now + 60_000, ring.getAlarmClockInfo().getTriggerTime());
        Intent i = Shadows.shadowOf(ring.operation).getSavedIntent();
        assertEquals(Alarms.CLOCK, i.getAction());
        assertEquals("basket_drum", i.getStringExtra("sound"));

        new AlarmReceiver().onReceive(app, i);
        Intent service = Shadows.shadowOf(app).getNextStartedService();
        assertEquals(AlarmService.class.getName(), service.getComponent().getClassName());
        assertEquals("05:30 · Buy ice", service.getStringExtra("title"));

        Intent plain = Shadows.shadowOf(set.stream().filter(a -> a.getAlarmClockInfo() == null).findFirst().get().operation).getSavedIntent();
        new AlarmReceiver().onReceive(app, plain);
        Notification n = Shadows.shadowOf(notes).getAllNotifications().get(0);
        assertEquals("https://beth-water-system.netlify.app/?go=stoo", Shadows.shadowOf(n.contentIntent).getSavedIntent().getDataString());
    }

    @Test
    public void aNewListReplacesTheOldOneAndAnEmptyOneClearsIt() throws Exception {
        long now = System.currentTimeMillis();
        Alarms.replace(app, new JSONArray().put(item(now + 60_000, true, "a", "", "/")).put(item(now + 90_000, true, "b", "", "/")));
        Alarms.replace(app, new JSONArray().put(item(now + 60_000, true, "c", "", "/")));
        assertEquals(1, clock.getScheduledAlarms().size());
        Alarms.replace(app, new JSONArray());
        assertEquals(0, clock.getScheduledAlarms().size());
    }

    @Test
    public void aRebootSetsTheAlarmsAgain() throws Exception {
        Alarms.replace(app, new JSONArray().put(item(System.currentTimeMillis() + 60_000, true, "Buy ice", "soko_bell", "/")));
        AlarmManager am = app.getSystemService(AlarmManager.class);
        for (ShadowAlarmManager.ScheduledAlarm a : new java.util.ArrayList<>(clock.getScheduledAlarms())) am.cancel(a.operation);
        assertEquals(0, clock.getScheduledAlarms().size());
        new BootReceiver().onReceive(app, new Intent(Intent.ACTION_BOOT_COMPLETED));
        assertEquals(1, clock.getScheduledAlarms().size());
    }

    @Test
    public void thereAreThreeAlarmSoundsAndEachIsItsOwnFile() {
        int[] ids = {R.raw.alarm_soko_bell, R.raw.alarm_mango_marimba, R.raw.alarm_basket_drum};
        String[] names = {"soko_bell", "mango_marimba", "basket_drum"};
        for (int k = 0; k < 3; k++) assertTrue(AlarmService.soundUri(app, new Intent().putExtra("sound", names[k])).toString().endsWith("/" + ids[k]));
        assertNotEquals(ids[0], ids[1]);
        // an unknown name still rings, with ours
        assertTrue(AlarmService.soundUri(app, new Intent().putExtra("sound", "nothing")).toString().endsWith("/" + ids[0]));
    }

    @Test
    public void itNeverAsksToReadMessagesOrToWatchTheScreen() throws Exception {
        // Play Protect blocks apps installed from a site when they ask for these; and nobody's messages are ours to read.
        PackageInfo p = app.getPackageManager().getPackageInfo(app.getPackageName(), PackageManager.GET_PERMISSIONS | PackageManager.GET_SERVICES);
        List<String> asked = Arrays.asList(p.requestedPermissions);
        for (String no : new String[]{Manifest.permission.READ_SMS, Manifest.permission.RECEIVE_SMS, Manifest.permission.BIND_NOTIFICATION_LISTENER_SERVICE, Manifest.permission.BIND_ACCESSIBILITY_SERVICE}) assertFalse(no, asked.contains(no));
        assertTrue(asked.contains(Manifest.permission.USE_EXACT_ALARM));
        assertTrue(asked.contains(Manifest.permission.RECEIVE_BOOT_COMPLETED));
    }

    @Test
    public void aSharedMpesaMessageOpensTheAgentWithIt() throws Exception {
        MainActivity a = org.robolectric.Robolectric.buildActivity(MainActivity.class, new Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, "TLK4X8Y2Z1 Confirmed. Ksh200.00 received from GRACE & CO")).get();
        java.lang.reflect.Field base = MainActivity.class.getDeclaredField("baseUri");
        base.setAccessible(true);
        base.set(a, Uri.parse(BuildConfig.APP_URL));
        java.lang.reflect.Method m = MainActivity.class.getDeclaredMethod("wanted", Intent.class);
        m.setAccessible(true);
        Uri to = Uri.parse((String) m.invoke(a, a.getIntent()));
        assertEquals("beth-water-system.netlify.app", to.getHost());
        assertEquals("TLK4X8Y2Z1 Confirmed. Ksh200.00 received from GRACE & CO", to.getQueryParameter("sms"));
        assertNull(m.invoke(a, new Intent(Intent.ACTION_VIEW, Uri.parse("https://somewhere-else.example/"))));
    }
}
