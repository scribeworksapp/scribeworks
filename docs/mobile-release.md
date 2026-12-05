# Releasing the ScribeWorks app

This is how a build of the phone app (`src/ScribeWorks.Mobile`) reaches TestFlight and Play internal testing. EAS
builds the app, never a CI runner. It is wired the same way as SlideWorks, but the store listing workflows are not set
up yet.

| Workflow | File | Trigger | Does |
|---|---|---|---|
| Mobile release | [mobile-release.yml](../.github/workflows/mobile-release.yml) | By hand, or a push to `main` that changes `src/ScribeWorks.Mobile/**` | Builds on EAS and, optionally, submits to TestFlight and Play internal testing. |
| CI caches | [ci-caches.yml](../.github/workflows/ci-caches.yml) | Push to `main`, or by hand | Saves the Android CI build's caches from `main`. Not part of a release. |

The version is `major.minor.patch`. Major and minor are the first two numbers of `expo.version` in
`src/ScribeWorks.Mobile/app.json`, changed by hand. The patch is the Mobile release run number, written into the
checkout by [store/app_version.py](../store/app_version.py) just before the build, so no version commit is ever
needed. The build number (iOS) and version code (Android) are EAS's counters (`appVersionSource: remote`).

To follow the run you just started:

```bash
sleep 10; gh run watch -R scribeworksapp/scribeworks --exit-status $(gh run list -R scribeworksapp/scribeworks --workflow mobile-release.yml -L 1 --json databaseId --jq '.[0].databaseId')
```

## Put a new build in testers' hands

```bash
gh workflow run mobile-release.yml -R scribeworksapp/scribeworks --ref main
```

`-f platform=android` or `-f platform=ios` builds one platform. `-f submit=false` builds and keeps the files without
sending them to a store. Each run spends EAS build credits and takes the next version number.

## Every merge goes to testers

A push to `main` that changes `src/ScribeWorks.Mobile/**` runs Mobile release on its own. The run builds the platform
named in the `MOBILE_AUTO_PLATFORM` repository variable (`android`, `ios` or `all`, and `android` when it is unset)
and submits it. Put `[skip release]` in the merge commit's message to skip it. Until the `EXPO_TOKEN` secret exists,
the workflow skips the run and leaves a notice.

## Get the built files

The build job uploads every file EAS made as the `app-builds` artifact (kept 90 days), named
`scribeworks-<platform>-<version>-<build>.<aab|ipa>`.

```bash
run=$(gh run list -R scribeworksapp/scribeworks --workflow mobile-release.yml -L 1 --json databaseId --jq '.[0].databaseId')
gh run download $run -R scribeworksapp/scribeworks -n app-builds -D app-builds
```

## One-time setup

A person does these steps by hand, because they need accounts.

### Expo

```bash
cd src/ScribeWorks.Mobile
npx eas-cli login
npx eas-cli init           # writes expo.owner and extra.eas.projectId into app.json; commit it
npx eas-cli credentials --platform ios       # distribution certificate and provisioning profile on EAS
npx eas-cli credentials --platform android   # Android upload keystore on EAS
```

Create an Expo robot token and add it as the `EXPO_TOKEN` repository secret:

```bash
gh secret set EXPO_TOKEN -R scribeworksapp/scribeworks
```

### Apple

- An App Store Connect app record for bundle id `app.scribeworks.mobile`.
- Its numeric app id in `src/ScribeWorks.Mobile/eas.json` as `submit.production.ios.ascAppId`.
- An App Store Connect API key on EAS (`eas credentials -p ios`) so `--auto-submit` can upload to TestFlight.

### Google Play

- The app created in Play Console with package `app.scribeworks.mobile`.
- One build uploaded by hand (the `.aab` from `app-builds`) before any API call works.
- A service account invited to it with release permissions, its key on EAS as the **Submissions** key
  (`eas credentials -p android`, production, Google Service Account).
- Roll out the first internal release by hand in Play Console. Until then Play accepts only drafts from the API, so
  `eas.json` says `releaseStatus: draft`. After that first release, change it to `completed` so every build rolls out
  to internal testers on its own.
