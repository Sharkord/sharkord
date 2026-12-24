# Sharkord mobile

The Android app: a native server list that loads each server's own web client in
a WebView. See [DEVELOPMENT.md](../../DEVELOPMENT.md#mobile-app) for how it fits
with the rest.

## Running it in the Android emulator

### 1. Install the tools (once)

- Run `bun install` at the root of the repository.
- Install JDK 17.
- Install the Android SDK, either with
  [Android Studio](https://developer.android.com/studio) or only its
  [command line tools](https://developer.android.com/studio#command-line-tools-only),
  extracted to `<sdk>/cmdline-tools/latest`.
- Turn on hardware acceleration. On Linux that is KVM: enable virtualization in
  the BIOS and make sure your user can access `/dev/kvm`.

### 2. Point the scripts to them (once)

Create `apps/mobile/.env.local` with the full path of both, `~` does not work
here:

```
JAVA_HOME=/path/to/jdk-17
ANDROID_HOME=/path/to/Android/Sdk
```

Git ignores this file, so `git clean -x` deletes it for good.

### 3. Create a virtual device (once)

In Android Studio, use the Device Manager. From a terminal, with both variables
exported:

```bash
cd "$ANDROID_HOME/cmdline-tools/latest/bin"
./sdkmanager --licenses
./sdkmanager "platform-tools" "emulator" "system-images;android-36;google_apis;x86_64"
./avdmanager create avd -n sharkord -d pixel_7 -k "system-images;android-36;google_apis;x86_64"
```

On an ARM computer, such as a Mac with Apple silicon, use `arm64-v8a` instead of
`x86_64`.

A device created from the terminal starts with both of these off. Turn them on
in `~/.android/avd/sharkord.avd/config.ini` to use your graphics card and your
computer's keyboard:

```
hw.gpu.enabled=yes
hw.keyboard=yes
```

### 4. Run the app

```bash
cd apps/mobile
bun run:android
```

It starts the emulator, builds the app, installs it and opens it. The first
build downloads the missing SDK packages and takes several minutes.

It is a release build without hot reload, so run it again after changing the
code in `apps/mobile`. After changing `app.json`, `plugins/` or the app icon,
run `bun prebuild` first.

### 5. Connect to a local server

The command forwards two ports, so the emulator reaches your computer as
`localhost`. Start Sharkord with `./start.sh` at the root of the repository,
then add one of these in the app:

| Address          | What it opens                                    |
| ---------------- | ------------------------------------------------ |
| `localhost:5173` | The dev client, changes to `apps/client` show up |
| `localhost:4991` | A built server                                   |

Voice works on both without https, because browsers trust `localhost`.

## Building an APK

```bash
bun build:apk
```

Use this instead of calling `gradlew` yourself. Gradle does not notice changes
in `packages/shared` or in the translations, so the script clears the old bundle
first.

## Troubleshooting

- **`spawn emulator ENOENT`**: `ANDROID_HOME` is not set. Check that
  `.env.local` exists.
- **`device 'emulator-5554' not found`**: an earlier emulator was still closing.
  Run the command again.
- **The app cannot reach `localhost`**: the ports are forwarded only until the
  emulator restarts. Run the command again.
