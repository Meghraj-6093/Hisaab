# Releasing Hisaab

There are two kinds of change. Pick one.

## Small change: screens, text, bug fixes

Nothing native changed: no new package with native code, no change to `app.json` plugins, icon or permissions. **Do not change the version.**

```powershell
npx eas-cli@latest update --channel preview --environment preview --message "What changed"
```

Android phones download it when the app opens and use it the next time it starts.

## New release: anything else, or a version you want to announce

1. In `app.json`, raise `version` (for example `1.1.0` to `1.2.0`) and add 1 to `android.versionCode`.
2. Build the APK:

```powershell
npx eas-cli@latest build --platform android --profile preview
```

3. Download the APK and name it `hisaab.apk`.
4. Publish a GitHub release whose tag is the version with a `v`. The first line of the notes is shown in the app.

```powershell
gh release create v1.2.0 hisaab.apk --title "1.2.0" --notes "What is new"
```

Phones show "A new version (1.2.0) is ready" on Home. The user taps Download, then Install.

## Checking by hand

Settings has a **Check for updates** row. On Android it installs a small update at once (the app restarts) or offers a new release to download. On the web app it reloads when a newer version has been deployed.

## Rules

- The release tag must match `version` in `app.json`. If the tag is higher than the version inside the APK, the banner stays after installing.
- A small update only reaches apps with the same `version`. After raising the version, publish a new release before sending updates.
- If a native package changed and you did not raise the version, do not send it as a small update. It can crash the app.
- The web app is separate: deploy it to Vercel again.
