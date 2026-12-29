package app.naim.fruit;

import android.app.Activity;
import android.app.KeyguardManager;
import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;
import android.content.IntentFilter;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.util.TypedValue;
import android.view.Gravity;
import android.view.KeyEvent;
import android.view.View;
import android.view.WindowManager;
import android.widget.Button;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.core.content.ContextCompat;
import androidx.core.content.res.ResourcesCompat;

/**
 * The alarm screen, over the lock screen with the screen turned on, like the phone's own clock: the time, what it is, and
 * Done, Ring again in 10 minutes and Stop. Done stops the alarm and opens the event's calendar day, where the page ticks it
 * off. Back does nothing: an alarm is answered, not swiped away.
 */
public class AlarmActivity extends Activity {
    private final BroadcastReceiver done = new BroadcastReceiver() {
        @Override
        public void onReceive(Context c, Intent i) {
            finish();
        }
    };

    @Override
    protected void onCreate(Bundle saved) {
        super.onCreate(saved);
        if (Build.VERSION.SDK_INT >= 27) {
            setShowWhenLocked(true);
            setTurnScreenOn(true);
        } else {
            getWindow().addFlags(WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED | WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON);
        }
        getWindow().addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON);
        // from the notification: an answer given there is carried out at once
        String answer = getIntent().getStringExtra("answer");
        if (answer != null) {
            answer(answer);
            return;
        }
        ContextCompat.registerReceiver(this, done, new IntentFilter(AlarmService.DONE), ContextCompat.RECEIVER_NOT_EXPORTED);
        setContentView(layout());
    }

    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        setIntent(intent);                                  // a second alarm while this one shows: its words
        if (intent.getStringExtra("answer") != null) answer(intent.getStringExtra("answer"));
        else setContentView(layout());
    }

    @Override
    protected void onDestroy() {
        try { unregisterReceiver(done); } catch (IllegalArgumentException ignored) { }
        super.onDestroy();
    }

    @Override
    public void onBackPressed() {
        // an alarm is answered, not swiped away
    }

    @Override
    public boolean onKeyDown(int keyCode, KeyEvent event) {
        // the volume keys quiet it, as on the phone's own clock (it rings again in ten minutes)
        if (keyCode == KeyEvent.KEYCODE_VOLUME_DOWN || keyCode == KeyEvent.KEYCODE_VOLUME_UP) {
            command(AlarmService.SNOOZE);
            finish();
            return true;
        }
        return super.onKeyDown(keyCode, event);
    }

    private int dp(float v) {
        return (int) TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_DIP, v, getResources().getDisplayMetrics());
    }

    private Typeface font(int id) {
        return ResourcesCompat.getFont(this, id);
    }

    private TextView text(String s, float sp, int color, int font) {
        TextView t = new TextView(this);
        t.setText(s);
        t.setTextSize(TypedValue.COMPLEX_UNIT_SP, sp);
        t.setTextColor(color);
        t.setTypeface(font(font));
        t.setGravity(Gravity.CENTER_HORIZONTAL);
        return t;
    }

    private Button button(String label, int fill, int ink, float height, View.OnClickListener tap) {
        Button b = new Button(this);
        b.setText(label);
        b.setAllCaps(false);
        b.setTypeface(font(R.font.jost));
        b.setTextSize(TypedValue.COMPLEX_UNIT_SP, 19);
        b.setTextColor(ink);
        GradientDrawable pill = new GradientDrawable();
        pill.setColor(fill);
        pill.setCornerRadius(dp(height / 2));
        b.setBackground(pill);
        b.setStateListAnimator(null);
        b.setOnClickListener(tap);
        LinearLayout.LayoutParams lp = new LinearLayout.LayoutParams(LinearLayout.LayoutParams.MATCH_PARENT, dp(height));
        lp.topMargin = dp(12);
        b.setLayoutParams(lp);
        return b;
    }

    private View layout() {
        Intent it = getIntent();
        String title = it.getStringExtra("title"), body = it.getStringExtra("body"), got = it.getStringExtra("got"), link = it.getStringExtra("link");
        int bg = ContextCompat.getColor(this, R.color.app_bg), flame = ContextCompat.getColor(this, R.color.app_accent), ink = ContextCompat.getColor(this, R.color.app_ink),
                dim = ContextCompat.getColor(this, R.color.app_dim), card = ContextCompat.getColor(this, R.color.app_card);
        // a small phone, or a large text size: everything a little closer, so Stop is never off the screen
        android.util.DisplayMetrics dm = getResources().getDisplayMetrics();
        boolean small = dm.heightPixels / dm.scaledDensity < 720;
        LinearLayout col = new LinearLayout(this);
        col.setOrientation(LinearLayout.VERTICAL);
        col.setBackgroundColor(bg);
        col.setGravity(Gravity.CENTER_HORIZONTAL);
        col.setPadding(dp(24), dp(small ? 28 : 64), dp(24), dp(small ? 20 : 40));
        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.emblem);
        col.addView(logo, new LinearLayout.LayoutParams(dp(small ? 48 : 64), dp(small ? 48 : 64)));
        String now = new java.text.SimpleDateFormat("h:mm", java.util.Locale.US).format(new java.util.Date());
        TextView clock = text(now, small ? 60 : 84, ink, R.font.bricolage);
        clock.setPadding(0, dp(small ? 8 : 24), 0, 0);
        col.addView(clock);
        // "10:00 · Buy gas": the event's name, without the time the clock already shows
        TextView what = text(title == null ? getString(R.string.app_name) : title.replaceFirst("^\\d{2}:\\d{2}\\s*·\\s*", ""), small ? 26 : 32, flame, R.font.bricolage);
        what.setPadding(0, dp(12), 0, dp(8));
        col.addView(what);
        if (body != null && !body.isEmpty()) col.addView(text(body, 18, dim, R.font.jost));
        col.addView(new View(this), new LinearLayout.LayoutParams(1, 0, 1f));
        if (link != null && link.startsWith("/") && !link.startsWith("//")) {
            col.addView(button(got == null || got.isEmpty() ? getString(R.string.alarm_got) : got, flame, bg, small ? 58 : 68, v -> answer("got")));
        }
        col.addView(button(getString(R.string.alarm_snooze), card, ink, small ? 54 : 60, v -> { command(AlarmService.SNOOZE); finish(); }));
        col.addView(button(getString(R.string.alarm_stop), card, ink, small ? 54 : 60, v -> answer(null)));
        return col;
    }

    private void command(String action) {
        try {
            startService(new Intent(this, AlarmService.class).setAction(action));
        } catch (RuntimeException ignored) {
        }
    }

    /** Stop the alarm; with "got" open the event's day and tick it off there, with "brief" only open it. */
    private void answer(String what) {
        command(AlarmService.STOP);
        String page = getIntent().getStringExtra("link");
        if (what == null || page == null || !page.startsWith("/") || page.startsWith("//")) {
            finish();
            return;
        }
        String p = "got".equals(what) ? page : page.replaceAll("[?&]done=1", "");
        Uri link = Uri.parse(java.net.URI.create(BuildConfig.APP_URL).resolve(p).toString());
        Intent open = new Intent(Intent.ACTION_VIEW, link, this, MainActivity.class)
                .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_CLEAR_TOP | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        KeyguardManager km = getSystemService(KeyguardManager.class);
        if (Build.VERSION.SDK_INT >= 26 && km != null && km.isKeyguardLocked()) {
            // the app opens behind the lock: unlock first, then it answers
            km.requestDismissKeyguard(this, new KeyguardManager.KeyguardDismissCallback() {
                @Override
                public void onDismissSucceeded() {
                    startActivity(open);
                    finish();
                }

                @Override
                public void onDismissCancelled() {
                    finish();
                }

                @Override
                public void onDismissError() {
                    startActivity(open);
                    finish();
                }
            });
        } else {
            startActivity(open);
            finish();
        }
    }
}
