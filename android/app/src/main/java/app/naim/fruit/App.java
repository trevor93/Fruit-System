package app.naim.fruit;

import android.app.Application;

/** Runs first in every start of the process, also when Android starts it only to ring an alarm with the app closed. */
public class App extends Application {
    @Override
    public void onCreate() {
        super.onCreate();
        Notify.ensureChannels(this);
        Alarms.rearm(this);
    }
}
