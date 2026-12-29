package app.naim.fruit;

import android.app.Activity;
import android.content.Intent;
import android.media.AudioAttributes;
import android.net.ConnectivityManager;
import android.os.Build;
import android.os.Bundle;
import android.os.Handler;
import android.os.Looper;
import android.speech.RecognitionListener;
import android.speech.RecognizerIntent;
import android.speech.SpeechRecognizer;
import android.speech.tts.TextToSpeech;
import android.speech.tts.UtteranceProgressListener;

import org.json.JSONObject;

import java.util.ArrayList;
import java.util.Locale;

/**
 * The Fruit Agent's ears and voice, both the phone's own. A WebView cannot listen, so Notify.shim gives the page a
 * webkitSpeechRecognition and window.naimAndroid.speak that end up here. With no internet the recogniser is asked to use
 * the language on the phone. Everything runs on the main thread, one turn at a time: a new one ends the one before.
 */
final class Voice {
    interface Out { void send(String kind, JSONObject value); }

    private final Activity activity;
    private final Out out;
    private final Handler main = new Handler(Looper.getMainLooper());
    private SpeechRecognizer ears;
    private int turn = 0;               // the page's id for the turn being heard; 0 when nobody is listening
    private TextToSpeech mouth;
    private boolean mouthReady;
    private String[] waiting;           // said before the voice was ready: {id, text, language}

    Voice(Activity activity, Out out) {
        this.activity = activity;
        this.out = out;
    }

    /* ---- listening ---- */

    void listen(int id, String language) {
        if (turn != 0) end(turn, "aborted");
        turn = id;
        hush();                         // it must not hear itself
        if (ears != null) { ears.destroy(); ears = null; }
        boolean online = online();
        try {
            if (!online && Build.VERSION.SDK_INT >= 31 && SpeechRecognizer.isOnDeviceRecognitionAvailable(activity)) {
                ears = SpeechRecognizer.createOnDeviceSpeechRecognizer(activity);
            } else if (SpeechRecognizer.isRecognitionAvailable(activity)) {
                ears = SpeechRecognizer.createSpeechRecognizer(activity);
            } else {
                end(id, "service-not-allowed");
                return;
            }
        } catch (RuntimeException e) {
            end(id, "service-not-allowed");
            return;
        }
        ears.setRecognitionListener(new Hearing(id, online));
        Intent i = new Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, language)
                .putExtra(RecognizerIntent.EXTRA_PARTIAL_RESULTS, true)
                .putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 1)
                .putExtra(RecognizerIntent.EXTRA_CALLING_PACKAGE, activity.getPackageName());
        if (!online) i.putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true);
        try { ears.startListening(i); } catch (RuntimeException e) { end(id, "not-allowed"); }
    }

    /** She let go of the button: what was heard so far is the answer. */
    void stop(int id) {
        if (id == turn && ears != null) ears.stopListening();
    }

    void abort(int id) {
        if (id != turn) return;
        if (ears != null) ears.cancel();
        end(id, "aborted");
    }

    private void end(int id, String error) {
        if (id != turn) return;
        turn = 0;
        JSONObject v = new JSONObject();
        try { v.put("id", id); if (error != null) v.put("error", error); } catch (Exception ignored) { }
        out.send("heardEnd", v);
    }

    private final class Hearing implements RecognitionListener {
        private final int id;
        private final boolean online;

        Hearing(int id, boolean online) {
            this.id = id;
            this.online = online;
        }

        private void words(Bundle b, boolean last) {
            ArrayList<String> all = b == null ? null : b.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION);
            if (id != turn || all == null || all.isEmpty() || all.get(0) == null || all.get(0).trim().isEmpty()) return;
            JSONObject v = new JSONObject();
            try { v.put("id", id).put("text", all.get(0)).put("final", last); } catch (Exception ignored) { }
            out.send("heard", v);
        }

        @Override public void onPartialResults(Bundle b) { words(b, false); }

        @Override
        public void onResults(Bundle b) {
            words(b, true);
            end(id, null);
        }

        @Override
        public void onError(int code) {
            String why;
            switch (code) {
                case SpeechRecognizer.ERROR_NO_MATCH:
                case SpeechRecognizer.ERROR_SPEECH_TIMEOUT: why = "no-speech"; break;
                case SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS: why = "not-allowed"; break;
                case SpeechRecognizer.ERROR_AUDIO: why = "audio-capture"; break;
                case SpeechRecognizer.ERROR_NETWORK:
                case SpeechRecognizer.ERROR_NETWORK_TIMEOUT:
                case SpeechRecognizer.ERROR_SERVER: why = "network"; break;
                default: why = online ? "aborted" : "network";   // offline, usually a language that is not on the phone yet
            }
            end(id, why);
        }

        @Override public void onReadyForSpeech(Bundle b) { }
        @Override public void onBeginningOfSpeech() { }
        @Override public void onRmsChanged(float v) { }
        @Override public void onBufferReceived(byte[] b) { }
        @Override public void onEndOfSpeech() { }
        @Override public void onEvent(int type, Bundle b) { }
    }

    /* ---- speaking ---- */

    void speak(String id, String text, String language) {
        if (mouth == null) {
            waiting = new String[]{id, text, language};
            mouth = new TextToSpeech(activity.getApplicationContext(), status -> main.post(() -> {
                mouthReady = status == TextToSpeech.SUCCESS;
                String[] w = waiting;
                waiting = null;
                if (!mouthReady) { if (w != null) said(w[0]); shutMouth(); return; }
                mouth.setAudioAttributes(new AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ASSISTANT)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build());
                mouth.setOnUtteranceProgressListener(new UtteranceProgressListener() {
                    @Override public void onStart(String u) { }
                    @Override public void onDone(String u) { main.post(() -> said(u)); }
                    @Override public void onError(String u) { main.post(() -> said(u)); }
                    @Override public void onStop(String u, boolean interrupted) { main.post(() -> said(u)); }
                });
                if (w != null) say(w[0], w[1], w[2]);
            }));
            return;
        }
        if (!mouthReady) {              // still opening: only the newest words matter
            if (waiting != null) said(waiting[0]);
            waiting = new String[]{id, text, language};
            return;
        }
        say(id, text, language);
    }

    private void say(String id, String text, String language) {
        String[] tags = language.startsWith("sw") ? new String[]{"sw-KE", "sw-TZ", "sw"} : new String[]{"en-KE", "en-GB", "en-US"};
        boolean has = false;
        for (String t : tags) if (mouth.setLanguage(Locale.forLanguageTag(t)) >= TextToSpeech.LANG_AVAILABLE) { has = true; break; }
        // a phone without a Swahili voice would read Swahili with English sounds: better silent than wrong
        if (!has && language.startsWith("sw")) { said(id); return; }
        if (mouth.speak(text, TextToSpeech.QUEUE_FLUSH, null, id) != TextToSpeech.SUCCESS) said(id);
    }

    void hush() {
        if (waiting != null) { said(waiting[0]); waiting = null; }
        if (mouth != null && mouthReady) mouth.stop();
    }

    private void said(String id) {
        JSONObject v = new JSONObject();
        try { v.put("id", id); } catch (Exception ignored) { }
        out.send("said", v);
    }

    private void shutMouth() {
        if (mouth != null) mouth.shutdown();
        mouth = null;
        mouthReady = false;
    }

    void close() {
        turn = 0;
        if (ears != null) ears.destroy();
        ears = null;
        shutMouth();
    }

    private boolean online() {
        ConnectivityManager cm = activity.getSystemService(ConnectivityManager.class);
        return cm != null && cm.getActiveNetwork() != null;
    }
}
