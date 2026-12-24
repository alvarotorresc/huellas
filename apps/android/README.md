# Android app

The static export of the web application inside [Capacitor](https://capacitorjs.com/), with the
native code a phone app needs: data messages that are shown and acknowledged with the app closed,
the camera and the photo picker, App Links, the session sealed by the Keystore, the back gesture and
an offline notice. The web side of it is in [`../web/src/native`](../web/src/native).

The name, the identifier, the domain and the code prefix come from
[`app-config.ts`](../../packages/shared/src/app-config.ts). The brand is three drawings in
[`res/drawable`](android/app/src/main/res/drawable): the cat of the launcher icon and the splash
screen, the same in one ink, and the mark of the notifications. See [BRAND.md](../../BRAND.md).

## Build

It needs Node 24, a JDK 21 and the Android SDK (`ANDROID_HOME`). From the root:

```sh
pnpm install
pnpm --filter @huellas/android apk:debug
```

The APK is left in `android/app/build/outputs/apk/debug/`. `sync` builds the web and copies it into
the project; Gradle refuses to run before it.

| Command                | What it does                                                 |
| ---------------------- | ------------------------------------------------------------ |
| `sync`, `sync:release` | Builds the web for one kind of build and copies it           |
| `apk:debug`            | `sync` and a debug APK                                       |
| `apk:release`          | A release APK, signed if a keystore is named                 |
| `bundle:release`       | The AAB that Google Play takes                               |
| `check:android`        | Unit tests and Android Lint                                  |
| `check:screens`        | The packaged screens in a headless Chrome, with a fake phone |

### Addresses

|         | API                     | Web                     |
| ------- | ----------------------- | ----------------------- |
| Debug   | `http://localhost:3101` | `http://localhost:3100` |
| Release | `https://api.<domain>`  | `https://<domain>`      |

`API_URL` and `WEB_URL` replace them. A release build only takes HTTPS. A phone reaches a debug API
on the computer over USB:

```sh
adb reverse tcp:3101 tcp:3101
adb reverse tcp:3100 tcp:3100
```

### Versions and signing

`versionName` is the version in [`package.json`](package.json); `versionCode` is derived from it
(`1.2.3` is `10203`) unless `ANDROID_VERSION_CODE` says otherwise. Signing takes
`ANDROID_KEYSTORE_FILE`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS` and
`ANDROID_KEY_PASSWORD`. The keystore never goes into the repository.

## Optional services

**Push.** Put the `google-services.json` of a Firebase project in `android/app/`. Without it the app
builds and runs, says that it cannot notify and leaves it to the emails. The API needs
`FCM_CREDENTIALS_FILE`.

**Google sign-in.** Build with `GOOGLE_SERVER_CLIENT_ID`, the web client of the API. The button is
hidden without it.

**Links that open the app.** The web serves `/.well-known/assetlinks.json` when
`ANDROID_CERT_SHA256` holds the fingerprints of the signing certificates, comma separated. Without a
verified domain, a link can still be tried by hand:

```sh
adb shell am start -a android.intent.action.VIEW -d 'https://<domain>/L-7K2QX' <applicationId>
```

## What the app may do

| Permission               | For                                                      |
| ------------------------ | -------------------------------------------------------- |
| Internet, network state  | The API, and saying at once that there is no connection  |
| Coarse and fine location | "Use my location", only while the app is open            |
| Notifications            | Asked after publishing or with a zone, never on arriving |
| Vibration                | The patterns of the design                               |

Firebase adds `WAKE_LOCK` and `RECEIVE`. There is no camera or storage permission: the system camera
takes the photo and the photo picker hands over only what was chosen.

Nothing is backed up or moved to another phone, the WebView is only debuggable in debug builds, other
sites open in the browser, and the packaged pages only run the scripts they were built with.
