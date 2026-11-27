# Mosaic Bloom — art-reveal block puzzle for Android

Drag blocks onto an 8×8 board. Every full row or column you clear **paints that strip of a hidden pixel artwork**. Paint the whole picture to finish the level and add it to your gallery.

## What makes it better than the usual block puzzle

| Area | What's in the build |
|---|---|
| **Fairness** | A "smart dealer": every tray has at least one piece that fits, and when the board gets crowded it deals pieces that complete a line *that paints new cells*. No unwinnable deals on onboarding levels. |
| **Juice** | Pieces lift above your finger, a ghost shows where they'll land, and lines about to clear glow in the piece's colour. Clears burst into particles, the art pops in with a wave that spreads outward from your piece, and the screen shakes. Chimes rise in a pentatonic scale as your combo builds, with matching haptics. |
| **Bloom splash** | Clearing 2+ lines at once or hitting an x3 combo also paints the neighbouring lines. This rewards skill and is unique to this game. |
| **Fast first win** | Level 1 starts 75% painted and takes about 90 seconds. Difficulty ramps through stone blocks from Level 5. |
| **Power-ups** | Undo, Rotate (earned on x3 combos) and Bomb (3×3 blast, earned by finishing a painting). |
| **No-frustration loss** | Each game gets one free revive, which clears the middle rows. This is where a rewarded ad goes later. |
| **Viral loop** | A Wordle-style **Daily Art**: the same seed and picture for everyone, with a streak 🔥. Sharing sends an **emoji mosaic of the painting** as text plus a 1080×1350 image card through the Android share sheet. |
| **Collection** | A gallery of the paintings you've completed. |
| **Retention basics** | Your game auto-saves after every move and resumes after the app is killed. Works fully offline. No internet permission. |

## Project layout

```
android/                         Android Studio project (Java, minSdk 26, targetSdk 35)
  app/src/main/assets/www/       The game (HTML5 canvas, no dependencies)
    index.html, style.css
    game.js                      engine, rendering, audio, sharing
    art.js                       12 original 16×16 artworks (add more here)
  app/src/main/java/.../MainActivity.java   WebView host + native haptics/share bridge
.github/workflows/android.yml    Cloud build: produces a debug APK artifact
tools/serve.js                   Local web server for testing in a browser
```

## Run it

**In a browser (fastest iteration):**
```
node tools/serve.js
```
Then open http://localhost:5173 (use the phone-sized device mode in your browser's dev tools).

**On a phone:**
1. Install Android Studio and open the `android/` folder. Let it sync, which downloads Gradle and the SDK.
2. Plug in your phone with USB debugging on, then press Run.

**Without Android Studio:** push this folder to a GitHub repository. The *Build Android APK* action produces `mosaic-bloom-debug-apk` under the run's Artifacts.

## Before publishing to Google Play

1. **Package name:** change `com.mosaicbloom.game` in `app/build.gradle.kts` (`applicationId` and `namespace`), the Java package folder, and `STORE_URL` in `game.js`.
2. **Name check:** search "Mosaic Bloom" on Play and in trademark databases (USPTO / WIPO). Don't use competitors' names in your title or keywords.
3. **Signing:** create an upload key in Android Studio (Build → Generate Signed Bundle). Put its details in `android/keystore.properties` (it's in .gitignore). Then build the release bundle with `gradle bundleRelease` and enroll in Play App Signing.
4. **Icon and screenshots:** the launcher icon is a vector mosaic. Play also needs a 512×512 PNG icon, a 1024×500 feature graphic and phone screenshots.
5. **AdMob (rewarded revive):** see the section below. Ads mean you need a privacy policy URL, and the Play Console *Data safety* form must declare the Advertising ID and data the AdMob SDK collects. Also tick "Contains ads".
6. **Testing track:** new personal developer accounts must run a **closed test with at least 12 testers for 14 days** before they can publish to production. Plan for this in your timeline.

## AdMob rewarded revive

When the board fills up, the **Watch ad to revive** button shows a rewarded video. Each game allows up to 2 revives. Watching the whole ad clears the middle 4 rows. Skipping it gives no revive. If no ad is available (offline, no fill, or no consent), the player gets the revive for free.

- **Consent:** on launch, Google's consent form (UMP) appears for users in the EEA, UK and Switzerland. Those users also see a **Privacy choices** button on the home screen. In AdMob, go to *Privacy & messaging*, create a **GDPR message** and publish it. Without that message, ads won't serve to those users.
- **Test vs real IDs:** debug builds always use Google's test ad IDs. **Never tap real ads on your own phone**, because AdMob can ban the account for invalid traffic.
- **Your real IDs (release builds only):**
  1. In AdMob, create an Android app and a **Rewarded** ad unit.
  2. Add them to `~/.gradle/gradle.properties` (keep them out of git):
     ```
     admobAppId=ca-app-pub-XXXXXXXXXXXXXXXX~YYYYYYYYYY
     admobRewardedId=ca-app-pub-XXXXXXXXXXXXXXXX/ZZZZZZZZZZ
     ```
  3. Build with `gradle bundleRelease`. If the properties are missing, release builds fall back to test IDs, which earn nothing.
- **app-ads.txt:** host the `app-ads.txt` line that AdMob gives you on the developer website listed in Play Console. Without it, fill and revenue drop.
