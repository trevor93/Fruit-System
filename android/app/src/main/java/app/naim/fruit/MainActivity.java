package app.naim.fruit;

import android.Manifest;
import android.annotation.SuppressLint;
import android.content.ActivityNotFoundException;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.graphics.Typeface;
import android.graphics.drawable.GradientDrawable;
import android.net.Uri;
import android.os.Build;
import android.os.Bundle;
import android.view.Gravity;
import android.view.View;
import android.view.ViewGroup;
import android.webkit.CookieManager;
import android.webkit.RenderProcessGoneDetail;
import android.webkit.ValueCallback;
import android.webkit.WebChromeClient;
import android.webkit.WebResourceError;
import android.webkit.WebResourceRequest;
import android.webkit.WebSettings;
import android.webkit.WebView;
import android.webkit.WebViewClient;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.ImageView;
import android.widget.LinearLayout;
import android.widget.TextView;

import androidx.activity.OnBackPressedCallback;
import androidx.activity.result.ActivityResultLauncher;
import androidx.activity.result.contract.ActivityResultContracts;
import androidx.annotation.NonNull;
import androidx.appcompat.app.AppCompatActivity;
import androidx.core.app.ActivityCompat;
import androidx.core.content.ContextCompat;
import androidx.core.content.res.ResourcesCompat;
import androidx.core.graphics.Insets;
import androidx.core.view.ViewCompat;
import androidx.core.view.WindowCompat;
import androidx.core.view.WindowInsetsCompat;
import androidx.core.splashscreen.SplashScreen;
import androidx.webkit.ScriptHandler;
import androidx.webkit.WebViewCompat;
import androidx.webkit.WebViewFeature;


import org.json.JSONObject;

import java.util.Collections;
import java.util.Set;

/**
 * The Fruit System for Android: the app's own site (BuildConfig.APP_URL) in a full-screen WebView, plus what only a native app can
 * do. After the first opening the site's service worker keeps every page on the phone, so it opens with no internet.
 * Notifications carry the fruit basket in the status bar, calendar alarms are the phone's own (Alarms), the agent listens
 * and speaks with the phone's own voice (Voice), and a new version installs over this one (Updater).
 */
public class MainActivity extends AppCompatActivity {

    private static final int REQ_AUDIO = 42;
    private static final int REQ_NOTIFY = 43;

    private WebView webView;
    private View offlineView;
    private boolean failed;                 // the page could not be reached: WebView still says "finished", for its own error page
    private android.net.ConnectivityManager.NetworkCallback backOnline;
    private Uri baseUri;

    private Voice voice;
    private int pendingListen;              // a turn waiting for the microphone permission
    private String pendingLanguage;
    private androidx.webkit.JavaScriptReplyProxy page;
    private ValueCallback<Uri[]> pendingFiles;
    private ScriptHandler notifyShim;
    private androidx.webkit.JavaScriptReplyProxy pendingPermReply;

    private final ActivityResultLauncher<Intent> filePicker = registerForActivityResult(
            new ActivityResultContracts.StartActivityForResult(), result -> {
                if (pendingFiles == null) return;
                pendingFiles.onReceiveValue(pickedFiles(result.getResultCode(), result.getData()));
                pendingFiles = null;
            });

    /** WebView's own FileChooserParams.parseResult keeps one file only; a picker that allowed several (an input with
     *  "multiple") returns them all in ClipData. */
    private static Uri[] pickedFiles(int code, Intent data) {
        if (code != RESULT_OK || data == null) return null;
        android.content.ClipData clip = data.getClipData();
        if (clip != null && clip.getItemCount() > 0) {
            java.util.ArrayList<Uri> out = new java.util.ArrayList<>();
            for (int i = 0; i < clip.getItemCount(); i++) {
                Uri u = clip.getItemAt(i).getUri();
                if (u != null) out.add(u);
            }
            if (!out.isEmpty()) return out.toArray(new Uri[0]);
        }
        return data.getData() != null ? new Uri[]{data.getData()} : null;
    }

    @Override
    protected void onCreate(Bundle savedInstanceState) {
        SplashScreen.installSplashScreen(this);
        super.onCreate(savedInstanceState);
        Notify.ensureChannels(this);

        baseUri = Uri.parse(BuildConfig.APP_URL);
        int bg = ContextCompat.getColor(this, R.color.app_bg);

        FrameLayout root = new FrameLayout(this);
        root.setBackgroundColor(bg);
        webView = new WebView(this);
        webView.setBackgroundColor(bg);
        root.addView(webView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        offlineView = buildOfflineView(bg);
        offlineView.setVisibility(View.GONE);
        root.addView(offlineView, new FrameLayout.LayoutParams(
                ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        setContentView(root);
        // Android 15 draws apps behind the status bar and the keyboard: keep the page clear of both
        WindowCompat.setDecorFitsSystemWindows(getWindow(), false);
        WindowCompat.getInsetsController(getWindow(), root).setAppearanceLightStatusBars(false);
        ViewCompat.setOnApplyWindowInsetsListener(root, (v, all) -> {
            Insets i = all.getInsets(WindowInsetsCompat.Type.systemBars() | WindowInsetsCompat.Type.displayCutout() | WindowInsetsCompat.Type.ime());
            v.setPadding(i.left, i.top, i.right, i.bottom);
            return WindowInsetsCompat.CONSUMED;
        });

        voice = new Voice(this, (kind, value) -> { if (page != null) page.postMessage(answer(kind, value)); });
        configureWebView();

        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (webView != null && webView.canGoBack()) {
                    webView.goBack();
                } else {
                    setEnabled(false);
                    getOnBackPressedDispatcher().onBackPressed();
                    setEnabled(true);
                }
            }
        });

        if (savedInstanceState != null && webView.restoreState(savedInstanceState) != null) {
            // restored
        } else {
            String to = wanted(getIntent());
            webView.loadUrl(to != null ? to : BuildConfig.APP_URL);
        }
        askForNotificationsOnce();
        // the internet came back while the "connect once" screen shows: go on without being asked
        backOnline = new android.net.ConnectivityManager.NetworkCallback() {
            @Override
            public void onAvailable(@NonNull android.net.Network network) {
                runOnUiThread(MainActivity.this::tryAgain);
            }
        };
        getSystemService(android.net.ConnectivityManager.class).registerDefaultNetworkCallback(backOnline);
    }

    @SuppressLint("SetJavaScriptEnabled")
    private void configureWebView() {
        WebSettings s = webView.getSettings();
        s.setJavaScriptEnabled(true);
        s.setDomStorageEnabled(true);
        s.setDatabaseEnabled(true);
        s.setMediaPlaybackRequiresUserGesture(false);   // alarms ring and the agent speaks without a tap
        s.setMixedContentMode(WebSettings.MIXED_CONTENT_NEVER_ALLOW);
        s.setAllowFileAccess(false);
        s.setAllowContentAccess(false);
        s.setSupportZoom(false);
        s.setUserAgentString(s.getUserAgentString() + " NaimAndroidApp/" + BuildConfig.VERSION_NAME + " (" + BuildConfig.APPLICATION_ID + ") FruitSystemApp/" + BuildConfig.VERSION_NAME);

        CookieManager.getInstance().setAcceptCookie(true);
        CookieManager.getInstance().setAcceptThirdPartyCookies(webView, false);

        installNotificationBridge();

        webView.setWebViewClient(new WebViewClient() {
            @Override
            public boolean shouldOverrideUrlLoading(WebView view, WebResourceRequest request) {
                Uri uri = request.getUrl();
                if (isAppUrl(uri)) return false;
                openExternally(uri);
                return true;
            }

            @Override
            public void onPageFinished(WebView view, String url) {
                if (!failed) offlineView.setVisibility(View.GONE);
            }

            @Override
            public void onReceivedError(WebView view, WebResourceRequest request, WebResourceError error) {
                if (!request.isForMainFrame()) return;
                failed = true;
                offlineView.setVisibility(View.VISIBLE);
            }

            // The page's renderer died (out of memory, or it crashed). Without this Android closes the whole app;
            // with it the app keeps running and opens the page again.
            @Override
            public boolean onRenderProcessGone(WebView view, RenderProcessGoneDetail detail) {
                ViewGroup parent = (ViewGroup) view.getParent();
                if (parent != null) parent.removeView(view);
                view.destroy();
                if (view == webView) webView = null;
                recreate();
                return true;
            }
        });

        webView.setWebChromeClient(new WebChromeClient() {
            @Override
            public boolean onShowFileChooser(WebView view, ValueCallback<Uri[]> callback, FileChooserParams params) {
                if (pendingFiles != null) pendingFiles.onReceiveValue(null);
                pendingFiles = callback;
                try {
                    Intent pick = params.createIntent();
                    // WebView's intent never allows several files, even for <input multiple>
                    if (params.getMode() == FileChooserParams.MODE_OPEN_MULTIPLE) pick.putExtra(Intent.EXTRA_ALLOW_MULTIPLE, true);
                    filePicker.launch(pick);
                    return true;
                } catch (ActivityNotFoundException e) {
                    pendingFiles = null;
                    return false;
                }
            }
        });

        // the page saves its own files through PhoneFiles; anything else opens outside the app
        webView.setDownloadListener((url, userAgent, contentDisposition, mimeType, length) -> openExternally(Uri.parse(url)));
    }

    // ── Notifications from the site ──────────────────────────────────────────────────────────────────────
    // A WebView has no web notifications. Before any page script runs, a small script (only on the app's own
    // site) gives the page a working Notification and registration.showNotification that hand the title and
    // body to the app, which shows them as Android notifications with the app's logo.
    private void installNotificationBridge() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.WEB_MESSAGE_LISTENER)
                || !WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        Set<String> origins = Collections.singleton(baseUri.getScheme() + "://" + baseUri.getHost());
        WebViewCompat.addWebMessageListener(webView, "NaimAndroid", origins, (view, message, sourceOrigin, isMainFrame, reply) -> {
            page = reply;
            try {
                JSONObject m = new JSONObject(message.getData());
                String kind = m.optString("kind");
                if ("notify".equals(kind)) {
                    String url = m.optString("url", "");
                    Uri target = url.isEmpty() ? null : Uri.parse(java.net.URI.create(BuildConfig.APP_URL).resolve(url).toString());
                    Notify.show(this, m.optString("title", getString(R.string.app_name)), m.optString("body", ""),
                            m.optString("tag", ""), isAppUrl(target) ? target : baseUri, m.optBoolean("urgent", false));
                }
                else if ("alarms".equals(kind)) {
                    // the coming week's alarms, armed on the phone so they ring with the app closed
                    org.json.JSONArray items = m.optJSONArray("items");
                    Alarms.replace(this, items == null ? new org.json.JSONArray() : items);
                    reply.postMessage(answer("alarms", String.valueOf(items == null ? 0 : items.length())));
                }
                else if ("update".equals(kind)) {
                    // the new version of this app, from the app's own site, installed over this one (same key)
                    String url = m.optString("url", "");
                    Uri apk = url.isEmpty() ? null : Uri.parse(java.net.URI.create(BuildConfig.APP_URL).resolve(url).toString());
                    if (isAppUrl(apk) && apk.getPath() != null && apk.getPath().endsWith(".apk")) Updater.start(this, apk.toString());
                }
                else if ("file".equals(kind)) {
                    String done = PhoneFiles.part(this, m);
                    if (!done.isEmpty()) reply.postMessage(answer("file", m.optString("id") + ":" + done));
                } else if ("print".equals(kind)) {
                    PhoneFiles.print(this, webView, m.optString("title", ""));
                }
                else if ("permission".equals(kind)) {
                    if (Notify.allowed(this)) reply.postMessage(answer("permission", "granted"));
                    else if (Build.VERSION.SDK_INT >= 33) {
                        pendingPermReply = reply;
                        ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY);
                    } else reply.postMessage(answer("permission", "denied"));
                } else if ("listen".equals(kind)) {
                    if (hasPermission(Manifest.permission.RECORD_AUDIO)) voice.listen(m.getInt("id"), m.optString("lang", "en-KE"));
                    else {
                        pendingListen = m.getInt("id");
                        pendingLanguage = m.optString("lang", "en-KE");
                        ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.RECORD_AUDIO}, REQ_AUDIO);
                    }
                } else if ("listenStop".equals(kind)) voice.stop(m.getInt("id"));
                else if ("listenAbort".equals(kind)) {
                    if (pendingListen == m.getInt("id")) pendingListen = 0;
                    voice.abort(m.getInt("id"));
                } else if ("speak".equals(kind)) voice.speak(m.optString("id"), m.optString("text"), m.optString("lang", "en-KE"));
                else if ("hush".equals(kind)) voice.hush();
            } catch (Exception ignored) {
            }
        });
        refreshNotifyShim();
    }

    private void refreshNotifyShim() {
        if (!WebViewFeature.isFeatureSupported(WebViewFeature.DOCUMENT_START_SCRIPT)) return;
        if (notifyShim != null) notifyShim.remove();
        Set<String> origins = Collections.singleton(baseUri.getScheme() + "://" + baseUri.getHost());
        String perm = Notify.allowed(this) ? "granted" : (Build.VERSION.SDK_INT >= 33 ? "default" : "denied");
        notifyShim = WebViewCompat.addDocumentStartJavaScript(webView, Notify.shim(perm), origins);
    }

    /** Asked once, after notifications are allowed: without it many phones hold back a closed app's alarms to save battery. */
    private void askToRunInBackgroundOnce() {
        if (Build.VERSION.SDK_INT < 23 || !Notify.allowed(this)) return;
        android.os.PowerManager pm = getSystemService(android.os.PowerManager.class);
        if (pm == null || pm.isIgnoringBatteryOptimizations(getPackageName())) return;
        SharedPreferences p = getSharedPreferences("app", MODE_PRIVATE);
        if (p.getBoolean("asked_battery", false)) return;
        p.edit().putBoolean("asked_battery", true).apply();
        try {
            startActivity(new Intent(android.provider.Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS,
                    Uri.parse("package:" + getPackageName())));
        } catch (ActivityNotFoundException ignored) {
        }
    }

    @Override
    protected void onResume() {
        super.onResume();
        askToRunInBackgroundOnce();
    }

    private void askForNotificationsOnce() {
        if (Build.VERSION.SDK_INT < 33 || Notify.allowed(this)) return;
        SharedPreferences p = getSharedPreferences("app", MODE_PRIVATE);
        if (p.getBoolean("asked_notify", false)) return;
        p.edit().putBoolean("asked_notify", true).apply();
        ActivityCompat.requestPermissions(this, new String[]{Manifest.permission.POST_NOTIFICATIONS}, REQ_NOTIFY);
    }

    private static String answer(String kind, Object value) {
        try {
            return new JSONObject().put("kind", kind).put("value", value).toString();
        } catch (Exception e) {
            return "{}";
        }
    }

    // ── lifecycle ────────────────────────────────────────────────────────────────────────────────────────
    @Override
    protected void onNewIntent(Intent intent) {
        super.onNewIntent(intent);
        String to = wanted(intent);
        if (to != null && webView != null) webView.loadUrl(to);
    }

    /** The page an intent asks for: a notification or alarm of this app, a link to its site, or an M-Pesa message shared to it. */
    private String wanted(Intent intent) {
        if (intent == null) return null;
        if (Intent.ACTION_SEND.equals(intent.getAction())) {
            String text = intent.getStringExtra(Intent.EXTRA_TEXT);
            return text == null || text.trim().isEmpty() ? null : baseUri.buildUpon().path("/").appendQueryParameter("sms", text.length() > 4000 ? text.substring(0, 4000) : text).build().toString();
        }
        return isAppUrl(intent.getData()) ? intent.getData().toString() : null;
    }

    @Override
    protected void onStop() {
        CookieManager.getInstance().flush();
        voice.hush();                       // it does not go on talking in a pocket
        super.onStop();
    }

    @Override
    public void onRequestPermissionsResult(int requestCode, @NonNull String[] permissions, @NonNull int[] results) {
        super.onRequestPermissionsResult(requestCode, permissions, results);
        boolean granted = results.length > 0 && results[0] == PackageManager.PERMISSION_GRANTED;
        if (requestCode == REQ_AUDIO && pendingListen != 0) {
            int id = pendingListen;
            pendingListen = 0;
            if (granted) voice.listen(id, pendingLanguage);
            else if (page != null) try { page.postMessage(answer("heardEnd", new JSONObject().put("id", id).put("error", "not-allowed"))); } catch (org.json.JSONException ignored) { }
        } else if (requestCode == REQ_NOTIFY) {
            refreshNotifyShim();
            if (pendingPermReply != null) {
                pendingPermReply.postMessage(answer("permission", granted ? "granted" : "denied"));
                pendingPermReply = null;
            }
        }
    }

    @Override
    protected void onSaveInstanceState(@NonNull Bundle outState) {
        super.onSaveInstanceState(outState);
        if (webView != null) webView.saveState(outState);
    }

    @Override
    protected void onDestroy() {
        voice.close();
        if (backOnline != null) getSystemService(android.net.ConnectivityManager.class).unregisterNetworkCallback(backOnline);
        if (webView != null) {
            webView.stopLoading();
            webView.destroy();
        }
        super.onDestroy();
    }

    // ── helpers ──────────────────────────────────────────────────────────────────────────────────────────
    private boolean isAppUrl(Uri uri) {
        return uri != null
                && "https".equalsIgnoreCase(uri.getScheme())
                && baseUri.getHost() != null
                && baseUri.getHost().equalsIgnoreCase(uri.getHost());
    }

    private boolean hasPermission(String p) {
        return ContextCompat.checkSelfPermission(this, p) == PackageManager.PERMISSION_GRANTED;
    }

    private void openExternally(Uri uri) {
        try {
            startActivity(new Intent(Intent.ACTION_VIEW, uri));
        } catch (ActivityNotFoundException ignored) {
        }
    }

    private void tryAgain() {
        if (webView == null || !failed) return;
        failed = false;
        webView.loadUrl(BuildConfig.APP_URL);
    }

    /** Only before the first opening: after it the service worker answers with no internet. */
    private View buildOfflineView(int bg) {
        float dp = getResources().getDisplayMetrics().density;
        Typeface display = ResourcesCompat.getFont(this, R.font.bricolage), text = ResourcesCompat.getFont(this, R.font.jost);
        LinearLayout box = new LinearLayout(this);
        box.setOrientation(LinearLayout.VERTICAL);
        box.setGravity(Gravity.CENTER);
        box.setBackgroundColor(bg);
        int pad = (int) (32 * dp);
        box.setPadding(pad, pad, pad, pad);

        ImageView logo = new ImageView(this);
        logo.setImageResource(R.drawable.emblem);
        box.addView(logo, new LinearLayout.LayoutParams((int) (84 * dp), (int) (84 * dp)));

        TextView title = new TextView(this);
        title.setText(R.string.offline_title);
        title.setTypeface(display);
        title.setTextColor(ContextCompat.getColor(this, R.color.app_ink));
        title.setTextSize(28);
        title.setGravity(Gravity.CENTER);
        title.setPadding(0, pad, 0, 0);

        TextView body = new TextView(this);
        body.setText(R.string.offline_body);
        body.setTypeface(text);
        body.setTextColor(ContextCompat.getColor(this, R.color.app_dim));
        body.setTextSize(17);
        body.setGravity(Gravity.CENTER);
        body.setPadding(0, pad / 3, 0, pad);

        Button retry = new Button(this);
        retry.setText(R.string.retry);
        retry.setAllCaps(false);
        retry.setTypeface(text);
        retry.setTextSize(18);
        retry.setTextColor(bg);
        GradientDrawable pill = new GradientDrawable();
        pill.setColor(ContextCompat.getColor(this, R.color.app_accent));
        pill.setCornerRadius(999 * dp);
        retry.setBackground(pill);
        retry.setPadding(pad, 0, pad, 0);
        retry.setOnClickListener(v -> tryAgain());

        box.addView(title);
        box.addView(body);
        box.addView(retry, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.WRAP_CONTENT, (int) (56 * dp)));
        return box;
    }
}
