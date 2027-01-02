# Read Your Bible for Android

The website in an Android app, with a Home screen widget. Website changes reach it by themselves. Only changes in this folder need a new version of the app.

## How it works

- `MainActivity` shows the live site in a WebView. It adds the share sheet, the back button, a "No connection" screen, and opens invite and widget links. Other sites open in the browser.
- On each screen change it reads `me`, which the web app saves in `localStorage`, and keeps only the widget key and the counts in `Store`. So the widget changes at once, even offline. The sign-in code is never copied.
- `Refresh` asks `/w/<key>` for new counts about every 30 minutes, for chapters that were read on another device.
- `Widget` draws the widget and `Reading` works out its words and numbers. The design is the owner's first widget, which was made in Claude: chapters on a yellow band and books on a grey one, read and left, by count and percent.
- The phone's list of widgets has four entries: Small, Wide, Tall and Large. Each is a class in `Widget.java` with its own `xml/widget_*.xml`, but all draw the same way, by the size they have. Never rename those classes, or widgets on people's Home screens disappear.
- Designs: small, wide (from 250 dp wide), tall (from 280 dp high) and large (both). Larger ones add the plan, what's up next and, from 460 dp high, how many chapters are due by each week. A wide widget of one row has a flat layout. `layout/preview_*.xml` are the samples in the phone's list of widgets, and `drawable-xhdpi/preview_*.webp` are pictures of them for Android 11 and earlier. Change them along with the design.

It depends on these parts of the website: `/w/<key>`, `/#/read/<book>/<chapter>`, and `me` with `widget`, `month`, `length`, `bits`, `last` and `log`. Apps that people have already installed rely on them, so only add to them.

## Build

Needs Java 17 or later and the Android SDK (`ANDROID_HOME`).

```bash
cd android
./gradlew testDebugUnitTest assembleDebug   # app/build/outputs/apk/debug/app-debug.apk
node facts.mjs                              # after changing facts(), nextOf() or the plan in ../src/app.js
```

The unit test compares `Reading` with the real `src/app.js` on made-up readers.

The debug build is called "Read Your Bible (test)" and has its own id, so it sits next to the real app. To use it with a local server instead of the live site, build with `-Psite=http://localhost:8799` and run `adb reverse tcp:8799 tcp:8799`.

## Release

The signed app is `app/build/outputs/apk/release/app-release.apk`, from `./gradlew testDebugUnitTest assembleRelease`. It can be shared as a file, without Google Play.

- It needs the owner's signing key and `android/keystore.properties`, with `file` (the full path of the key), `password` and `alias`. Git ignores both. Never commit them: this repo is public.
- Always sign with the same key. A phone only installs an update that has the same key as the app it replaces. If the key is lost, people have to uninstall the app and install a new one.
- SHA-256 of the key's certificate, which is public: `CF:01:A1:10:C4:D6:57:67:0A:88:AD:3C:CF:36:34:0A:99:36:64:DD:DE:7E:C5:4E:5E:A6:97:65:6F:80:35:49`.
- The app id is `app.readyourbible`. It can never change, since phones would see a different app.
- Raise `versionCode` and `versionName` for each release.
- There are no automatic updates outside Google Play. Website changes still arrive by themselves.
- Google is starting to check who makes apps that are installed outside Google Play. The owner can register the app id and the key's SHA-256 in Play Console, under Android developer verification.
- For Google Play later, upload this same key to Play App Signing. With another key, people who have the shared file can't update from Google Play.
- For invite links to open in the app by themselves, the website needs `/.well-known/assetlinks.json` with the key's SHA-256.
