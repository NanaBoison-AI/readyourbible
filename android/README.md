# Read Your Bible for Android

The website in an Android app, with a Home screen widget. Website changes reach it by themselves. Only changes in this folder need a new version of the app.

## How it works

- `MainActivity` shows the live site in a WebView. It adds the share sheet, the back button, a "No connection" screen, and opens invite and widget links. Other sites open in the browser.
- On each screen change it reads `me`, which the web app saves in `localStorage`, and keeps only the widget key and the counts in `Store`. So the widget changes at once, even offline. The sign-in code is never copied.
- `Refresh` asks `/w/<key>` for new counts about every 30 minutes, for chapters that were read on another device.
- `Widget` draws the widget and `Reading` works out its words and numbers. The design is the owner's first widget, which was made in Claude: chapters on a yellow band and books on a grey one, read and left, by count and percent.
- Sizes: small, wide (from 250 dp wide), tall (from 280 dp high) and large (both). Larger ones add the plan, what's up next and, from 460 dp high, how many chapters are due by each week. A wide widget of one row has a flat layout. `layout/widget_preview.xml` is the sample picture in the phone's list of widgets, so change it along with the design.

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

## Before a real release

- Make a signing key and keep it outside this public repo, with a copy somewhere safe. Without it, nobody who has the app can get updates.
- The app id is `app.readyourbible`. It can never change after the first release.
- Raise `versionCode` for each release.
- For invite links to open in the app by themselves, the website needs `/.well-known/assetlinks.json` with the key's fingerprint.
