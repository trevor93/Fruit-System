# The Fruit System for Android

The native app `app.naim.fruit`: the live site in a full-screen WebView, plus what only a native app can do. Java, Android
Gradle Plugin 8.7.3, SDK 35, Android 7.0 and up; made from the Hotel System's app, which came from the company template.

- **Notifications with the client's own mark.** The white fruit basket in the status bar (`drawable-*/ic_stat_notify`), the full
  logo beside the message, the app's own ring (`raw/fruit_ring`), two channels: Fruit Agent, and Payments and orders.
- **Alarms of the calendar** (`window.naimAndroid.setAlarms`): set as the phone's own alarm clocks, so they ring with the app
  closed, the screen locked and no internet, on a loop with the sound chosen in the calendar (Market Bell, Mango Marimba, Basket
  Drum); Done, Ring again in 10 minutes, Stop. Set again after a reboot, an update or a change of the clock.
- **Ears and voice** (`Voice`): the phone's own speech recognition and voice, also without a network when the language is on the phone.
- **Share an M-Pesa message to the app** from Messages, and the agent writes the payment down. The app never asks to read
  messages: Play Protect blocks apps installed from a site when they ask for that, and payments come from the till by themselves
  once the site is connected.
- **Files** go to Downloads (`PhoneFiles`), and the **Update** button installs a new version over this one (`Updater`).
- After the first opening everything works with no internet (the site's service worker).

Not connected yet, on purpose: Firebase. Pushes to a closed app need `app.naim.fruit` in the Firebase project `naim-apps`, its
`google-services.json`, and `PushService` from the Hotel's app. Alarms, reminders and the day's own messages do not need it.

## Test, build, publish
```bash
echo "sdk.dir=$HOME/android-sdk" > local.properties
./test.sh                                   # the app's own classes on Android's framework, no phone needed
./gradlew --no-daemon --max-workers=2 assembleRelease
```
The release key (`naim-release.jks` and `keystore.properties`) lives on the box in `~/.config/naim-android/`. Copy both here to
build and delete them after; `.gitignore` refuses them. The same key every time: phones refuse an update signed with another one.

A new version: raise `versionCode` and `versionName` in `app/build.gradle`, build, copy the APK to
`apps/web/public/downloads/FruitSystem.apk`, write the same version in `version.json` beside it, push.

Icons: `python3 android/make_icons.py`. Sounds: `python3 scripts/sounds/make_fruit_sounds.py`.
