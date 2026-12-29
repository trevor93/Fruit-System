package app.naim.fruit;

import android.Manifest;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.media.AudioAttributes;
import android.content.pm.PackageManager;
import android.graphics.Bitmap;
import android.graphics.BitmapFactory;
import android.net.Uri;
import android.os.Build;

import androidx.core.app.NotificationCompat;
import androidx.core.app.NotificationManagerCompat;
import androidx.core.content.ContextCompat;

/**
 * Android notifications for the Fruit System: the app's own logo in the status bar (a white silhouette, as Android requires)
 * and in full colour beside the message, the app's colour, heads-up on screen, sound and vibration.
 * Tapping one opens the app at the page the notification is about.
 */
final class Notify {
    // The app's own notification sound (res/raw/<SOUND>), or "" for the phone's default.
    // Channels keep the sound they were made with, so an app with its own sound uses its own channel ids.
    static final String SOUND = "fruit_ring";
    static final String ALERTS = SOUND.isEmpty() ? "alerts" : "alerts_" + SOUND;
    static final String URGENT = SOUND.isEmpty() ? "urgent" : "urgent_" + SOUND;
    private static final String SEEN = "notified";      // what was already shown, so nothing is announced twice
    private static long lastSound = 0;                   // the sound plays once even when two alerts come together

    private Notify() {
    }

    static void ensureChannels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        NotificationManager nm = c.getSystemService(NotificationManager.class);
        Uri sound = soundUri(c);
        NotificationChannel alerts = new NotificationChannel(ALERTS, c.getString(R.string.channel_alerts), NotificationManager.IMPORTANCE_HIGH);
        alerts.setDescription(c.getString(R.string.channel_alerts_about));
        alerts.enableVibration(true);
        alerts.setShowBadge(true);
        NotificationChannel urgent = new NotificationChannel(URGENT, c.getString(R.string.channel_urgent), NotificationManager.IMPORTANCE_HIGH);
        urgent.setDescription(c.getString(R.string.channel_urgent_about));
        urgent.enableVibration(true);
        urgent.setVibrationPattern(new long[]{0, 600, 300, 600, 300, 600});
        urgent.setShowBadge(true);
        if (sound != null) {
            AudioAttributes aa = new AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_NOTIFICATION)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION).build();
            alerts.setSound(sound, aa);
            urgent.setSound(sound, aa);
        }
        nm.createNotificationChannel(alerts);
        nm.createNotificationChannel(urgent);
    }

    static Uri soundUri(Context c) {
        if (SOUND.isEmpty()) return null;
        int id = c.getResources().getIdentifier(SOUND, "raw", c.getPackageName());
        return id == 0 ? null : Uri.parse("android.resource://" + c.getPackageName() + "/" + id);
    }

    /** True the first time this alert (tag, title and text) is seen; the last 200 are remembered across restarts. */
    static synchronized boolean firstTime(Context c, String tag, String title, String body) {
        String key = String.valueOf(((tag == null ? "" : tag) + "|" + title + "|" + body).hashCode());
        SharedPreferences p = c.getSharedPreferences(SEEN, Context.MODE_PRIVATE);
        String all = p.getString("keys", "");
        if (("," + all + ",").contains("," + key + ",")) return false;
        java.util.ArrayList<String> keys = new java.util.ArrayList<>();
        if (!all.isEmpty()) keys.addAll(java.util.Arrays.asList(all.split(",")));
        keys.add(key);
        while (keys.size() > 200) keys.remove(0);
        p.edit().putString("keys", android.text.TextUtils.join(",", keys)).apply();
        return true;
    }

    static boolean allowed(Context c) {
        if (Build.VERSION.SDK_INT >= 33
                && ContextCompat.checkSelfPermission(c, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) {
            return false;
        }
        return NotificationManagerCompat.from(c).areNotificationsEnabled();
    }

    static void show(Context c, String title, String body, String tag, Uri open, boolean urgent) {
        if (!allowed(c)) return;
        if (!firstTime(c, tag, title, body)) return;   // the same alert again: already shown once
        Intent i = new Intent(c, MainActivity.class)
                .setAction(Intent.ACTION_VIEW)
                .setData(open)
                .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
        int id = tag == null || tag.isEmpty() ? (int) (System.currentTimeMillis() & 0x7fffffff) : tag.hashCode();
        PendingIntent pi = PendingIntent.getActivity(c, id, i, PendingIntent.FLAG_IMMUTABLE | PendingIntent.FLAG_UPDATE_CURRENT);
        Bitmap logo = BitmapFactory.decodeResource(c.getResources(), R.drawable.emblem);
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, urgent ? URGENT : ALERTS)
                .setSmallIcon(R.drawable.ic_stat_notify)
                .setColor(ContextCompat.getColor(c, R.color.app_accent))
                .setLargeIcon(logo)
                .setContentTitle(title)
                .setContentText(body)
                .setStyle(new NotificationCompat.BigTextStyle().bigText(body))
                .setPriority(NotificationCompat.PRIORITY_HIGH)
                .setCategory(urgent ? NotificationCompat.CATEGORY_ALARM : NotificationCompat.CATEGORY_MESSAGE)
                .setDefaults(SOUND.isEmpty() ? NotificationCompat.DEFAULT_ALL : NotificationCompat.DEFAULT_VIBRATE | NotificationCompat.DEFAULT_LIGHTS)
                .setOnlyAlertOnce(true)
                .setAutoCancel(true)
                .setContentIntent(pi);
        Uri sound = soundUri(c);
        long now = System.currentTimeMillis();
        if (now - lastSound < 60_000) b.setSilent(true);            // a second alert within the minute: no second sound
        else { lastSound = now; if (sound != null) b.setSound(sound); } // (Android 7: the channel-less sound)
        try {
            NotificationManagerCompat.from(c).notify(id, b.build());
        } catch (SecurityException ignored) {
        }
    }

    /** Runs before the page's own scripts on the app's site only. perm is the current Android permission state. */
    static String shim(String perm) {
        return "(function(){if(!window.NaimAndroid||window.__naimNotify)return;window.__naimNotify=1;"
                + "var turn=0,hearing={},saying={},perm='" + perm + "';"
                + "function send(t,o){o=o||{};var d=o.data||{};NaimAndroid.postMessage(JSON.stringify({kind:'notify',"
                + "title:String(t||''),body:String(o.body||''),tag:String(o.tag||''),url:String(d.url||o.url||''),"
                + "urgent:!!o.requireInteraction}));}"
                + "function N(t,o){send(t,o);this.title=t;this.body=(o||{}).body||'';this.onclick=null;this.onclose=null;}"
                + "N.prototype.close=function(){};N.prototype.addEventListener=function(){};"
                + "Object.defineProperty(N,'permission',{get:function(){return perm;}});"
                + "function ask(kind){return new Promise(function(res){var h=function(e){var m;try{m=JSON.parse(e.data);}catch(x){return;}"
                + "if(m.kind!==kind)return;NaimAndroid.removeEventListener('message',h);res(m.value);};"
                + "NaimAndroid.addEventListener('message',h);NaimAndroid.postMessage(JSON.stringify({kind:kind}));});}"
                + "N.requestPermission=function(cb){return ask('permission').then(function(p){perm=p;if(cb)cb(p);return p;});};"
                + "window.naimAndroid={permission:function(){return perm;}"
                + ",setAlarms:function(items){NaimAndroid.postMessage(JSON.stringify({kind:'alarms',items:items||[]}));}"
                + ",update:function(u){NaimAndroid.postMessage(JSON.stringify({kind:'update',url:String(u||'')}));}"
                + ",files:1,file:function(part){NaimAndroid.postMessage(JSON.stringify(Object.assign({kind:'file'},part)));}"
                + ",onFile:function(fn){NaimAndroid.addEventListener('message',function(e){var m;try{m=JSON.parse(e.data);}catch(x){return;}if(m.kind==='file')fn(m.value);});}"
                + ",print:function(t){NaimAndroid.postMessage(JSON.stringify({kind:'print',title:String(t||'')}));}"
                + ",speak:function(t,l){var id=String(++turn);NaimAndroid.postMessage(JSON.stringify({kind:'speak',id:id,text:String(t||''),lang:l}));"
                + "return new Promise(function(res){saying[id]=res;setTimeout(function(){if(saying[id]){delete saying[id];res();}},60000);});}"
                + ",hush:function(){NaimAndroid.postMessage(JSON.stringify({kind:'hush'}));}"
                + "};"
                + "window.print=function(){window.naimAndroid.print(document.title);};"
                // the page's speech recognition, answered by the phone's own recogniser (Voice)
                + "function R(){this.lang='en-KE';this.interimResults=false;this.continuous=false;this.onresult=this.onend=this.onerror=this.onstart=null;}"
                + "R.prototype.start=function(){if(this.id)throw new Error('already started');this.id=++turn;hearing[this.id]=this;NaimAndroid.postMessage(JSON.stringify({kind:'listen',id:this.id,lang:this.lang}));if(this.onstart)this.onstart();};"
                + "R.prototype.stop=function(){if(this.id)NaimAndroid.postMessage(JSON.stringify({kind:'listenStop',id:this.id}));};"
                + "R.prototype.abort=function(){if(this.id)NaimAndroid.postMessage(JSON.stringify({kind:'listenAbort',id:this.id}));};"
                + "NaimAndroid.addEventListener('message',function(e){var m;try{m=JSON.parse(e.data);}catch(x){return;}var v=m.value||{},r;"
                + "if(m.kind==='said'){if(saying[v.id]){saying[v.id]();delete saying[v.id];}return;}"
                + "r=hearing[v.id];if(!r)return;"
                + "if(m.kind==='heard'){if(r.onresult&&(v.final||r.interimResults)){var one=[{transcript:v.text,confidence:1}];one.isFinal=!!v.final;r.onresult({resultIndex:0,results:[one]});}}"
                + "else if(m.kind==='heardEnd'){delete hearing[v.id];r.id=0;if(v.error&&r.onerror)r.onerror({error:v.error});if(r.onend)r.onend();}});"
                + "window.webkitSpeechRecognition=window.SpeechRecognition=R;"
                + "window.Notification=N;"
                + "if(window.ServiceWorkerRegistration){ServiceWorkerRegistration.prototype.showNotification=function(t,o){send(t,o);return Promise.resolve();};"
                + "ServiceWorkerRegistration.prototype.getNotifications=function(){return Promise.resolve([]);};}"
                + "})();";
    }
}
