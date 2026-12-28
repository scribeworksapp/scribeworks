# Releasing the ScribeWorks app

How a build of the phone app (`src/ScribeWorks.Mobile`) reaches TestFlight, Play internal testing and, later, the
stores. Every journey below is a command you can paste. The listing text and images live in `store/`; the app is built
on EAS, never on a runner.

The workflows. Store submit is started by hand (`workflow_dispatch`) from `main`. Mobile release also starts by hand,
and it starts itself on a push to `main` that changes the app or `store/`. Store listing and CI caches start
themselves, as the Trigger column says:

| Workflow | File | Trigger | Does |
|---|---|---|---|
| Mobile release | [mobile-release.yml](../.github/workflows/mobile-release.yml) | By hand, or a push to `main` that changes `src/ScribeWorks.Mobile/**` or `store/**` | Builds on EAS, optionally submits to TestFlight and Play internal testing, [sets up TestFlight](#testflight-testers), pushes the store listing, and [tags the release with its journey file](#what-a-release-leaves-behind). A push run [does all of it, on both platforms](#every-merge-goes-to-testers-and-the-stores). |
| Store submit | [store-submit.yml](../.github/workflows/store-submit.yml) | By hand | Sends the build testers already have to review. Never pushes the listing. |
| Store listing | [store-listing.yml](../.github/workflows/store-listing.yml) | Pull requests that touch `store/**` | Pull-request check for `store/`. Not a required check (it is path-filtered). |
| CI caches | [ci-caches.yml](../.github/workflows/ci-caches.yml) | Push to `main`, or by hand | Saves the Android CI build's caches from `main`. Not part of a release. |
| Wear release | [wear-release.yml](../.github/workflows/wear-release.yml) | By hand, from `main` | Builds the Wear OS bundle and uploads it to a Wear OS track of the same Play listing. See [Releasing the Wear app](#releasing-the-wear-app). |

The version is `major.minor.patch`. Major and minor are the first two numbers of `expo.version` in
`src/ScribeWorks.Mobile/app.json`, changed by hand. The patch is the Mobile release run number, written into the
checkout by [store/app_version.py](../store/app_version.py) just before the build, so no version commit is ever
needed. The build number (iOS) and version code (Android) are EAS's counters (`appVersionSource: remote`).

Every journey ends with the same line, which follows the run you just started (the `sleep` lets GitHub register it).
For Store submit, change `mobile-release.yml` to `store-submit.yml`.

```bash
sleep 10; gh run watch -R scribeworksapp/scribeworks --exit-status $(gh run list -R scribeworksapp/scribeworks --workflow mobile-release.yml -L 1 --json databaseId --jq '.[0].databaseId')
```

Before the first run, do the [one-time setup](#one-time-setup).

## Put a new build in testers' hands

Builds iOS and Android on EAS, submits them (TestFlight, and the Play internal track), sets up TestFlight for the iOS
build (see [TestFlight testers](#testflight-testers)), and pushes both listings.

```bash
gh workflow run mobile-release.yml -R scribeworksapp/scribeworks --ref main
sleep 10; gh run watch -R scribeworksapp/scribeworks --exit-status $(gh run list -R scribeworksapp/scribeworks --workflow mobile-release.yml -L 1 --json databaseId --jq '.[0].databaseId')
```

Internal TestFlight testers see the build 5 to 30 minutes after upload; external testers need Apple's beta review
(add `-f external=true` to send it).
Play internal testers see it after the submit: `releaseStatus` in `eas.json` is `completed`, so the internal release
rolls out with no Play Console step (see [Google Play](#google-play)).

## Every merge goes to testers and the stores

A push to `main` that changes the app (`src/ScribeWorks.Mobile/**`) or the listing (`store/**`) runs Mobile release
on its own, with everything on:
- It builds on EAS and submits the build to TestFlight and Play internal testing. Play internal testing rolls it out
  with no click.
- It sets up TestFlight for the build and pushes the store listing (text, screenshots, and the Play icon and feature
  graphic). The iOS listing goes in the same run as the build, so the Prepare for Submission version matches it.
- It never submits for review. That is still [Store submit](../.github/workflows/store-submit.yml), by hand.
- It covers the platforms in the `MOBILE_AUTO_PLATFORM` repository variable (`android`, `ios` or `all`; unset means
  `all`), and uses EAS build credits and a version number like any build.
- `[skip release]` anywhere in the merge commit's message skips it.
- A second merge while a build runs waits for it (the workflow's concurrency group), and is never cancelled.

To limit merges to Android builds:

```bash
gh variable set MOBILE_AUTO_PLATFORM -R scribeworksapp/scribeworks --body android
```

## TestFlight testers

After an iOS build reaches TestFlight, the `testflight` job ([store/testflight.py](../store/testflight.py)) sets up
TestFlight through the App Store Connect API, waiting for Apple to process the build (up to 60 minutes). It is the
only place TestFlight is changed, and it does the same thing on every run, so running it again is safe.

| What | From |
|---|---|
| Test Information: beta description | `store/ios/testflight/en-US/description.txt` |
| Test Information: marketing and privacy URLs | The listing's `store/ios/metadata/en-US/marketing_url.txt` and `privacy_url.txt` |
| Test Information: feedback email | `TESTFLIGHT_FEEDBACK_EMAIL` secret, else `APP_REVIEW_EMAIL` |
| Beta App Review: notes | The listing's `store/ios/metadata/review_information/notes.txt` |
| Beta App Review: contact and sign-in | `APP_REVIEW_*` secrets (see [GitHub secrets](#github-secrets)) |
| What to Test, on the new build | The merge commit's subject, then `store/ios/testflight/en-US/what_to_test.txt` |
| External groups, created if missing, with their public link on or off | `store/ios/testflight/groups.json` |
| External testers, added to each group marked `"testers": true` and never removed | `TESTFLIGHT_TESTERS` secret: emails separated by commas or new lines |

The contact, sign-in and tester emails are secrets because the repository and its Actions logs are public: the job
never prints them and masks them in the log. A public link is never printed either; copy it from App Store Connect.

**Internal testers** need no review and get every build. They must be App Store Connect users, so add them by hand:
Users and Access, **+**, a role such as Customer Support, with access to ScribeWorks only. Then tick them in the
internal group EAS made, **Team (Expo)**, under TestFlight, Internal Testing. Up to 100 people.

**External testers** never see App Store Connect. Apple reviews each build first (Beta App Review, usually within a
day). Every run gives the app a new version number, and Apple reviews the first build of each version, so expect a
review for each build you send. To add a friend:

```bash
gh secret set TESTFLIGHT_TESTERS -R scribeworksapp/scribeworks   # paste the whole list, one email per line
gh workflow run mobile-release.yml -R scribeworksapp/scribeworks --ref main -f platform=ios -f build=false -f listing=false -f external=true
sleep 10; gh run watch -R scribeworksapp/scribeworks --exit-status $(gh run list -R scribeworksapp/scribeworks --workflow mobile-release.yml -L 1 --json databaseId --jq '.[0].databaseId')
```

With `build=false`, the job uses the newest processed build and leaves its What to Test text alone. External testing
needs the `APP_REVIEW_*` contact secrets and a feedback email, and the job refuses `--external` without them. Once
Apple approves the build, your friend gets an email, installs the **TestFlight** app and installs ScribeWorks from it.
Guideline 4.8 (Sign in with Apple) applies to Beta App Review if the server's sign-in page offers a third-party login.

A merge sends its build to the external groups only when this repository variable is set:

```bash
gh variable set TESTFLIGHT_EXTERNAL -R scribeworksapp/scribeworks --body true
```

## Build one platform

Each run spends EAS build credits and takes the next version number, so build only what changed.

```bash
gh workflow run mobile-release.yml -R scribeworksapp/scribeworks --ref main -f platform=android
sleep 10; gh run watch -R scribeworksapp/scribeworks --exit-status $(gh run list -R scribeworksapp/scribeworks --workflow mobile-release.yml -L 1 --json databaseId --jq '.[0].databaseId')
```

Use `-f platform=ios` for iOS. The listing of the other platform is not pushed either.

## Build without submitting

Builds and keeps the files, sends nothing to a store.

```bash
gh workflow run mobile-release.yml -R scribeworksapp/scribeworks --ref main -f submit=false -f listing=false
sleep 10; gh run watch -R scribeworksapp/scribeworks --exit-status $(gh run list -R scribeworksapp/scribeworks --workflow mobile-release.yml -L 1 --json databaseId --jq '.[0].databaseId')
```

## Get the built files

The build job uploads every file EAS made as the `app-builds` artifact (kept 90 days), named
`scribeworks-<platform>-<version>-<build>.<aab|ipa>`. A run where EAS failed still leaves the files of any build that
finished.

```bash
run=$(gh run list -R scribeworksapp/scribeworks --workflow mobile-release.yml -L 1 --json databaseId --jq '.[0].databaseId')
gh run download $run -R scribeworksapp/scribeworks -n app-builds -D app-builds
ls app-builds
```

The first Play upload is a file from here (see [Play](#google-play)).

## Change the listing

The text and images in `store/` are the whole listing; nobody edits them in the consoles except the
[items set by hand](#set-by-hand-once).

1. Edit `store/` and open a pull request. [Store listing](../.github/workflows/store-listing.yml) runs the `store/`
   unit tests, stages the listing, checks the stores' limits and images, and dry-runs both stores. Play validates the
   whole edit and discards it. The App Store dry run only downloads the current listing: it proves the key, the app
   record and the runner, not the text or screenshots, so App Store problems show up at the push.
2. The merge pushes it ([every merge goes to the stores](#every-merge-goes-to-testers-and-the-stores)). To push it
   again by hand, Android alone can go on its own:

   ```bash
   gh workflow run mobile-release.yml -R scribeworksapp/scribeworks --ref main -f platform=android -f build=false -f submit=false
   sleep 10; gh run watch -R scribeworksapp/scribeworks --exit-status $(gh run list -R scribeworksapp/scribeworks --workflow mobile-release.yml -L 1 --json databaseId --jq '.[0].databaseId')
   ```

3. For iOS, push the listing in the same run as a build. Apple takes name, subtitle, keywords and screenshots only
   while a version is on Prepare for Submission, and the iOS push needs `APP_VERSION` (the run computes it with
   `store/app_version.py --print`). A listing-only run has a different run number from the build, so it would rename
   the pending version and no longer match the build TestFlight has.

   ```bash
   gh workflow run mobile-release.yml -R scribeworksapp/scribeworks --ref main -f platform=ios
   sleep 10; gh run watch -R scribeworksapp/scribeworks --exit-status $(gh run list -R scribeworksapp/scribeworks --workflow mobile-release.yml -L 1 --json databaseId --jq '.[0].databaseId')
   ```

Things the listing push does not do for you:

- `deliver` sets `demo_account_required` from the `APP_REVIEW_DEMO_USER` and `APP_REVIEW_DEMO_PASSWORD` secrets on
  every push: on when both are set, off when they are not.
- One `MIRROR_LOCALES` list in [store/stage_images.py](../store/stage_images.py) serves both stores, but Apple and Play
  use different locale codes. It is empty today; before adding a locale, check that its code is valid in both.
- A locale that `MIRROR_LOCALES` mirrors must not also be committed under `store/`: staging refuses it.
- Text files in `store/` have no trailing newline or spaces (`supply` counts every byte against Play's limits).
- The app's own icons and splash come from `design/brand` and are not part of the listing.

## Releasing the Wear app

The Wear OS app and the Apple Watch app (see [watch-remote.md](watch-remote.md)) ship differently.

- **Apple Watch.** It is a target inside the iOS app, so the normal iOS build carries it. The first signed build needs its bundle id registered: follow [Before the first iOS build with the watch app](watch-remote.md#before-the-first-ios-build-with-the-watch-app-for-joel).
- **Wear OS.** EAS builds only the phone app, so the Wear bundle comes from the Wear release workflow. It is a separate bundle in the same Play listing (`app.scribeworks.mobile`).

### One-time setup (by hand)

1. Put the Play upload key in four GitHub secrets. Download the Android upload keystore from EAS with `npx eas-cli credentials --platform android` (production, then the option to download the existing keystore). It prints the keystore file, its password, the key alias and the key password. Then:

   ```bash
   base64 -w0 keystore.jks | gh secret set WEAR_UPLOAD_KEYSTORE_BASE64 -R scribeworksapp/scribeworks
   gh secret set WEAR_UPLOAD_KEYSTORE_PASSWORD -R scribeworksapp/scribeworks
   gh secret set WEAR_UPLOAD_KEY_ALIAS -R scribeworksapp/scribeworks
   gh secret set WEAR_UPLOAD_KEY_PASSWORD -R scribeworksapp/scribeworks
   ```

   `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` is already set for the store jobs and is the fifth secret the workflow reads. Delete the keystore file from your disk afterwards.
2. In Play Console, add Wear OS as a form factor for the app (Test and release, Advanced settings, Form factors, Add form factor, Wear OS). Play takes Wear bundles only on Wear tracks, and the form factor has to exist first.
3. Upload the Wear OS screenshots (1:1) to the Wear OS part of the store listing, and answer the Wear OS questions Play asks. Play states the exact size and count; check its form. Take the screenshots from the `wear-screenshots` artifact of a CI run, or from the mock-ups in `design/scr-562-watch-remote/png/`. Play reviews the Wear form factor separately, so expect a review the first time.
4. Check that the service account's release permission covers the Wear tracks. It is not checked here.

### Each release

The workflow runs from `main` only. `phone_version_code` has no default, because the Wear version code is `1000000000 + phone_version_code` and has to be unique. Take it from EAS:

```bash
cd src/ScribeWorks.Mobile
npx eas-cli build:version:get -p android -e production
```

Then:

```bash
PHONE_VERSION_CODE=123   # replace with the number from the command above
gh workflow run wear-release.yml -R scribeworksapp/scribeworks --ref main -f phone_version_code="$PHONE_VERSION_CODE"
sleep 10; gh run watch -R scribeworksapp/scribeworks --exit-status $(gh run list -R scribeworksapp/scribeworks --workflow wear-release.yml -L 1 --json databaseId --jq '.[0].databaseId')
```

| Input | Default | Means |
|---|---|---|
| `phone_version_code` | none, required | The phone app's current Android version code. |
| `track` | `wear:qa` | The Play track. Wear tracks are the track name with a `wear:` prefix. `wear:qa` is Wear internal testing. The workflow refuses anything without `wear:`. |
| `release_status` | `draft` | Keep `draft` until the Wear OS form factor is set up and reviewed in Play Console. Then `completed` rolls it out. |

The workflow builds the signed bundle, keeps it as the `wear-release-aab` artifact (30 days) and uploads it to Play with fastlane `supply`, using `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON`. If the upload step fails, download the artifact and upload it by hand in Play Console on the Wear OS track.

Nobody has run this workflow yet. It needs the five secrets and the Wear OS form factor first, and a first dispatch can't happen before they exist. The `wear:` prefix comes from Google's tracks page, which names `wear:qa`, `wear:beta` and `wear:production`; the first real dispatch confirms it. A release started with one of the four `WEAR_UPLOAD_*` secrets missing fails at once and names the secret.

## Start the Play closed test

A new personal Play developer account must run a closed test with at least 12 testers for 14 days before Play allows
production, so start early. `name+tag@gmail.com` addresses count as one Google account.

1. In Play Console, create the closed test track and add the testers (a list, by hand).
2. Promote the internal release. While the app is a draft app, use `draft`, then send that release for review in Play
   Console under Publishing overview:

   ```bash
   gh workflow run store-submit.yml -R scribeworksapp/scribeworks --ref main -f platform=android -f play_track=alpha -f play_release_status=draft
   sleep 10; gh run watch -R scribeworksapp/scribeworks --exit-status $(gh run list -R scribeworksapp/scribeworks --workflow store-submit.yml -L 1 --json databaseId --jq '.[0].databaseId')
   ```

Store submit promotes the internal track's rolled-out release, so roll the build out on the internal track first.

## Go live

Only after the closed test has run its 14 days, the [items set by hand](#set-by-hand-once) are done and the
[before-submission list](#before-submission) is ticked.

```bash
gh workflow run store-submit.yml -R scribeworksapp/scribeworks --ref main -f platform=all -f play_track=production -f play_release_status=completed
sleep 10; gh run watch -R scribeworksapp/scribeworks --exit-status $(gh run list -R scribeworksapp/scribeworks --workflow store-submit.yml -L 1 --json databaseId --jq '.[0].databaseId')
```

- Play: promotes the internal release to production as a full release, which goes to Google's review. Until the app's
  first review, Play refuses anything but a draft outside internal testing; use `-f play_release_status=draft` once.
- App Store: attaches the newest processed TestFlight build to the version on Prepare for Submission and submits it
  for review. Release after approval is manual (the listing push sets `automatic_release false`).

## What a release leaves behind

Every finished build leaves a Git tag and a pre-release on GitHub, both named `app-v<version>` (for example
`app-v0.0.47`). The tag marks the commit that was built. The pre-release holds one file, `app-journey.mjs`: the app's
own HTTP clients and a scripted journey of what the app does (sign in, upload, read back). It is a pre-release, never
the latest release.

A pull request's `app-compat` check reads both. It finds the commit from the tag and compares the phone's OpenAPI
document with the one at that commit. It runs the journey file against the pull request's server, so a change that
breaks an app people still have fails before it merges. Mobile release's `publish-journey` job creates them after the
build, and uploads the file again if you re-run it.

Don't delete these tags or pre-releases. Without them the check can't tell what a build needed, and it stops covering
that build.

A build counts as supported for 60 days after its commit. To keep an older one, add its version to `also` in
`src/contracts/app-support.json`, in a pull request:

```json
{ "days": 60, "also": ["0.0.47"] }
```

To run the checks on your machine, from the repository root:

```bash
(cd src && pnpm --dir ScribeWorks.Mobile run journey:build)
dotnet run --project src/ScribeWorks.AppCompat
dotnet run --project src/ScribeWorks.AppCompat -- journeys --old-servers
```

The last one needs Docker. Exit code 0 means passed, 1 a check failed, 2 a check couldn't run.

## Bump the major or minor version

Change the first two numbers of `expo.version` in `src/ScribeWorks.Mobile/app.json` (for example `0.0.0` to `0.1.0`) in
a pull request. Never lower them: the stores refuse a version below one they already have. The patch stays `0` in git;
CI replaces it with the run number.

## When a run fails

| What you see | What it means | Fix |
|---|---|---|
| `Add the EXPO_TOKEN repository secret first` | The build job found no `EXPO_TOKEN`. | `gh secret set EXPO_TOKEN -R scribeworksapp/scribeworks` with an Expo robot token. |
| `Add the ASC_API_KEY_ID repository secret first` (or `_ISSUER_ID`, `_P8`) | An App Store listing or submit job found a missing secret. | Set it (see [secrets](#github-secrets)). |
| `Add the GOOGLE_PLAY_SERVICE_ACCOUNT_JSON repository secret first` | A Play job found no service account key. | Set it. |
| `Package not found` from Play | The service account is not invited to the app, or no build was ever uploaded. | Invite it with release permissions in Play Console, and upload one build by hand. |
| `Google Service Account Keys cannot be set up in --non-interactive mode` | EAS has no Play key in the Submissions slot (a key in the FCM V1 slot does not count). The build itself still finishes on EAS. | Add it (see [Google Play](#google-play)), then `npx eas-cli submit -p android --profile production --id <build id> --non-interactive` from `src/ScribeWorks.Mobile`. |
| `Only releases with status draft may be created on draft app` | The Play app has not been reviewed yet. | Run Store submit with `-f play_release_status=draft`, then send the release for review in Play Console. |
| The iOS listing push fails, or name, keywords or screenshots do not change | No version is on Prepare for Submission (Apple allows those fields only then), or the version does not match the build. | In App Store Connect create the next version, then push the listing in the same run as the build. |
| `You must provide a value for the attribute 'contactLastName'` (or `contactEmail`, `contactPhone`) on the iOS listing push | The App Review record exists but has no contact. The first push creates it with only the notes; Apple then refuses every update until the contact is set. | Set the `APP_REVIEW_*` secrets (see [GitHub secrets](#github-secrets)), then push again. The listing push sends them. |
| `App Store Connect API Keys cannot be set up in --non-interactive mode` | EAS has no App Store Connect key for submissions in the app's iOS credentials. The build itself still finishes on EAS. | Add one (see [Expo](#expo)), then `npx eas-cli submit -p ios --profile production --id <build id> --non-interactive` from `src/ScribeWorks.Mobile`. |
| `testflight: build M.m.p never arrived after 60 minutes` (or `was still processing`) | The upload failed, or Apple is slow. | Check the EAS submission and App Store Connect, TestFlight. When the build shows there, rerun with `-f build=false`; that uses the newest processed build. |
| `testflight: --external needs ...` | External testing was asked for, but a secret it needs is missing. | Set the secrets the message names. |
| `testflight: Set all of the App Review contact secrets or none` (also on the listing push) | Only some of a group of `APP_REVIEW_*` secrets are set. | Set the rest, or delete them all. |
| `Could not turn the public link ... on yet` (a warning) | Apple turns a group's public link on only once the group has a build. | Nothing to do: the next run tries again. |
| `403` when saving a built file | expo.dev refuses Python's default `Python-urllib` agent. | `store/save_builds.py` already sends its own User-Agent; if it returns, check that header was not removed. |
| EAS build fails, or the run is red but `app-builds` has a file | EAS failed on one platform after the other finished. | Read the EAS log link in the run; the finished file is in `app-builds`. |
| Build credits exhausted | Each build run uses credits. | Build one platform, or wait for the credits to renew. |
| Store listing's dry run passes but shows a "secret yet" notice | That store's secrets do not exist yet, so its dry run is skipped. | Add the secrets (see [GitHub secrets](#github-secrets)). |
| Store listing's App Store or Play dry run is red on a pull request | A store's secrets are only partly set or are wrong, or the runner cannot run fastlane's App Store steps. | Fix the secrets; if only the App Store job fails, set the `STORE_IOS_RUNNER` variable to `macos-latest`. |
| Store submit fails at once | It was not run from `main`. | Add `--ref main`. |
| Tick-nothing error at the start of Mobile release | Neither `build` nor `listing` is on. | Tick one. |

## One-time setup

All of this is by hand: it needs accounts and a person, and no agent does it. Until it is done the workflows fail
early with the messages above, and the Store listing dry-run jobs are skipped with a notice.

### Expo

```bash
cd src/ScribeWorks.Mobile
npx eas-cli login
npx eas-cli init           # writes expo.owner and extra.eas.projectId into app.json; commit it
npx eas-cli credentials --platform ios       # creates the distribution certificate and provisioning profile on EAS
npx eas-cli credentials --platform android   # creates the Android upload keystore on EAS
npx eas-cli config --platform android --profile production   # run once: confirms eas-cli accepts the comments in eas.json
```

`--auto-submit` to TestFlight needs an App Store Connect API key in the app's iOS credentials on EAS, as the
**submissions** key: run `npx eas-cli credentials --platform ios`, then production, then App Store Connect API Key, and
either add a key or use one the Expo account already has. Without it the iOS submit fails with
`App Store Connect API Keys cannot be set up in --non-interactive mode`.

Credentials live on EAS, never in GitHub secrets or the repo. Create an Expo robot token for `EXPO_TOKEN` and add the
other secrets to the repository (see [GitHub secrets](#github-secrets)).

### Apple

- An App Store Connect app record for bundle id `app.scribeworks.mobile`.
- An App Store Connect API key (key id, issuer id, `.p8` file).
- The record's numeric app id goes in `src/ScribeWorks.Mobile/eas.json` as `submit.production.ios.ascAppId`.
- App Review Information comes from the `APP_REVIEW_*` secrets (see [GitHub secrets](#github-secrets)): the
  contact (first and last name, email, phone) and the sign-in (the hosted server's review account,
  `SCRIBEWORKS_TEST_USER_EMAIL` and `SCRIBEWORKS_TEST_USER_PASSWORD`). They are secrets, not files, because the repo is public. The
  listing push and the `testflight` job send them with the committed `review_information/notes.txt`; while they are
  unset, both leave whatever App Store Connect holds.

### Google Play

- The app created in Play Console with package `app.scribeworks.mobile`.
- A service account invited to it with release permissions.
- One build uploaded by hand (take the `.aab` from [`app-builds`](#get-the-built-files)) before any API call works.
- Roll out the first internal release by hand in Play Console (Testing, Internal testing, the release, Roll out).
  Until one release has been rolled out, Play accepts only drafts from the API, and a submit with `eas.json`'s
  `releaseStatus: completed` fails. After that first release, every build rolls out to internal testers on its own.
- The Play service account key on EAS as the **Submissions** key (`eas credentials -p android`, production, Google
  Service Account, the submissions option, not the FCM V1 push notifications one). Without it `--auto-submit` fails
  with `Google Service Account Keys cannot be set up in --non-interactive mode`.

- Foreground service declarations (Play Console, App content, Foreground service permissions), each with a short video
  of the feature, for every type the merged manifest can hold:
  - `microphone`: recording with the screen off;
  - `dataSync`: transcribing and uploading after Stop, with the phone locked.

  Bluetooth voice recorders are left out of the first Android release, so there is no `connectedDevice` service to
    declare. The background service is the only thing that copies from a recorder, so the app doesn't offer them on
    Android at all. iPhone is not affected. To bring them back:
    - restore the service, the two receivers and `RECEIVE_BOOT_COMPLETED` in the manifest of `modules/background-copy`;
    - restore `FOREGROUND_SERVICE_CONNECTED_DEVICE` in `app.json`;
    - remove the Android check in `src/plaud/recordersAvailable.ts`;
    - restore the recorder paragraph in the Play listing;
    - declare `connectedDevice` in Play Console, with a video.
- Data safety: declare microphone audio and the Bluetooth connection, and give the account-deletion URL. Declare the voice print by hand as well. If a person makes a voice profile, the app records them reading three passages and sends the audio to their own server. The phone then downloads their voice print (a biometric identifier) from that server and keeps it in secure storage, readable after first unlock, on that device only and out of cloud backup. The print never goes to the ScribeWorks project. It is deleted on sign-out, on device removal, or after 30 days without a sync.

### GitHub secrets

In `scribeworksapp/scribeworks`, as repository secrets:

| Name | For |
|---|---|
| `EXPO_TOKEN` | The build job (an Expo robot token). |
| `ASC_API_KEY_ID`, `ASC_API_KEY_ISSUER_ID`, `ASC_API_KEY_P8` | The App Store listing, submit and `testflight` jobs (`P8` is the key file's text). |
| `APP_REVIEW_FIRST_NAME`, `APP_REVIEW_LAST_NAME`, `APP_REVIEW_EMAIL`, `APP_REVIEW_PHONE` | The App Review contact, for the App Store and for Beta App Review. All four or none. |
| `APP_REVIEW_DEMO_USER`, `APP_REVIEW_DEMO_PASSWORD` | The reviewers' sign-in: the same values as the hosted server's `SCRIBEWORKS_TEST_USER_EMAIL` and `SCRIBEWORKS_TEST_USER_PASSWORD`. Both or neither. |
| `TESTFLIGHT_FEEDBACK_EMAIL` | Optional. Where TestFlight feedback goes; unset, `APP_REVIEW_EMAIL`. |
| `TESTFLIGHT_TESTERS` | Optional. External testers' emails, one per line or separated by commas. |
| `TESTFLIGHT_EXTERNAL` (a variable, not a secret) | `true` sends each merge's iOS build to the external groups. |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | The Play listing and submit jobs (the key file's text). |
| `STORE_IOS_RUNNER` (a variable, not a secret) | Runner label for the App Store jobs. Empty means `ubuntu-latest`; set `macos-latest` if fastlane's App Store steps fail on Linux. |

```bash
gh secret set EXPO_TOKEN -R scribeworksapp/scribeworks
gh secret set ASC_API_KEY_ID -R scribeworksapp/scribeworks
gh secret set ASC_API_KEY_ISSUER_ID -R scribeworksapp/scribeworks
gh secret set ASC_API_KEY_P8 -R scribeworksapp/scribeworks < AuthKey_XXXXXXXXXX.p8
gh secret set GOOGLE_PLAY_SERVICE_ACCOUNT_JSON -R scribeworksapp/scribeworks < play-service-account.json
# Each prompts for its value, so nothing lands in the shell history.
for name in APP_REVIEW_FIRST_NAME APP_REVIEW_LAST_NAME APP_REVIEW_EMAIL APP_REVIEW_PHONE \
            APP_REVIEW_DEMO_USER APP_REVIEW_DEMO_PASSWORD TESTFLIGHT_FEEDBACK_EMAIL TESTFLIGHT_TESTERS; do
  gh secret set "$name" -R scribeworksapp/scribeworks
done
```

On fork pull requests (no secrets) the Store listing dry-run jobs are skipped with one notice. On this repository,
each dry run is skipped with a notice until its store's secrets exist, and runs for real from then on.

### Set by hand, once

No API sets these.

| Store | Item |
|---|---|
| Apple | App Privacy (the "nutrition label"; declare the voice print by hand. If a person makes a voice profile, the app records them reading three passages and sends the audio to their own server. The phone then downloads their voice print (a biometric identifier) from that server and keeps it in secure storage, readable after first unlock, on that device only and out of cloud backup. The print never goes to the ScribeWorks project. It is deleted on sign-out, on device removal, or after 30 days without a sync.); pricing and availability; EU trader status; internal TestFlight testers (App Store Connect users, see [TestFlight testers](#testflight-testers)). The App Review contact and demo login come from the `APP_REVIEW_*` secrets (the reviewer taps Sign in with email on the server's sign-in page). |
| Play | Data safety form (declare microphone audio and the Bluetooth connection, and give the account-deletion URL; declare the voice print by hand. If a person makes a voice profile, the app records them reading three passages and sends the audio to their own server. The phone then downloads their voice print (a biometric identifier) from that server and keeps it in secure storage, readable after first unlock, on that device only and out of cloud backup. The print never goes to the ScribeWorks project. It is deleted on sign-out, on device removal, or after 30 days without a sync.); content rating (IARC questionnaire); target audience; ads declaration; app access (reviewer login: the same review account); account-deletion URL; category; the closed-test tester list and countries. |

### Before submission

- `https://scribeworks.app/privacy` must exist (it is the listing's privacy URL).
- Turn on the review account on the hosted server (`https://prod.scribeworks.app`): set `SCRIBEWORKS_TEST_USER_EMAIL`
  and `SCRIBEWORKS_TEST_USER_PASSWORD` and restart. The server creates the person as an approved member; check that
  **Sign in with email** shows on its sign-in page. Set the same pair as the `APP_REVIEW_DEMO_USER` and
  `APP_REVIEW_DEMO_PASSWORD` secrets and in Play's App access. See
  [docs/people.md](people.md#the-app-store-review-account).
- Approve the listing copy in `store/`.
- Check App Store guideline 4.8 (Sign in with Apple) against the sign-in methods the server offers. Internal TestFlight
  is not reviewed, external TestFlight and the App Store are.
- Apple 5.1.1(v) asks for account deletion inside the app; the app has none yet, so check it before the first review.
