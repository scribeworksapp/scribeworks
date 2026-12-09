# ScribeWorks app

The ScribeWorks phone app is built with Expo, expo-router and TypeScript. It is the package `scribe-works-mobile` in
the pnpm workspace at `src/`. Local development uses a development build, never Expo Go, and EAS makes the release
builds.

## Commands

From the repo root, after `pnpm install --frozen-lockfile` in `src/`:

| What                                                       | Command                                                     |
| ---------------------------------------------------------- | ----------------------------------------------------------- |
| Everything CI checks (Prettier, ESLint, tsc, Vitest, Jest) | `pnpm --dir src/ScribeWorks.Mobile run check`               |
| Pure-module tests (`*.test.ts`, Vitest)                    | `pnpm --dir src/ScribeWorks.Mobile exec vitest run <files>` |
| Screen tests (`*.spec.tsx`, Jest with jest-expo)           | `pnpm --dir src/ScribeWorks.Mobile exec jest <files>`       |
| Bundle for Android without a device                        | `pnpm --dir src/ScribeWorks.Mobile run export:android`      |

## Development build

`android/` and `ios/` are generated and gitignored.

```bash
cd src/ScribeWorks.Mobile
npx expo prebuild                 # generates android/ and ios/
npx expo run:android              # or: npx expo run:ios (macOS only); builds, installs and starts Metro
```

To start Metro alone later (the dev client is already installed), run `pnpm start` (`expo start --dev-client`).

`expo prebuild` rewrites the `android` and `ios` scripts in `package.json`. Don't commit that change, `android/` or
`ios/`. Run `git checkout -- package.json` after a prebuild.

The Mobile release workflow makes the release build on EAS. See [docs/mobile-release.md](../../docs/mobile-release.md).

## Screens and routes

The tabs are Recordings, Sources and Settings; everything else opens above them. Colours come from `useTheme()`
(`src/theme/`), which follows the system light or dark setting.

| Screen                    | Route file                       | Screen component                                                                 |
| ------------------------- | -------------------------------- | -------------------------------------------------------------------------------- |
| Sign in                   | `app/sign-in.tsx`                | `src/screens/signIn/SignInScreen.tsx`                                            |
| Recordings (tab)          | `app/(tabs)/index.tsx`           | `src/screens/home/RecordingsScreen.tsx`                                          |
| Record                    | `app/record.tsx`                 | `src/screens/record/RecordScreen.tsx`                                            |
| Recording                 | `app/recording/[id].tsx`         | `src/screens/recording/RecordingScreen.tsx`                                      |
| Shared recording          | `app/shared-recording/[id].tsx`  | `src/screens/sharedRecording/SharedRecordingScreen.tsx`                          |
| Sources (tab)             | `app/(tabs)/sources.tsx`         | `src/screens/sources/SourcesScreen.tsx`                                          |
| Settings (tab)            | `app/(tabs)/settings.tsx`        | `src/screens/settings/SettingsScreen.tsx` (nine groups, see below)               |
| Vocabulary                | `app/vocabulary.tsx`             | `src/screens/settings/VocabularyScreen.tsx`                                      |
| Lock screen start         | `app/lock-screen-start.tsx`      | `src/screens/settings/LockStartScreen.tsx`                                       |
| Buttons and shortcuts     | `app/buttons-and-shortcuts.tsx`  | `src/screens/settings/ButtonsScreen.tsx`                                         |
| Voice recorder connect    | `app/plaud/connect.tsx`          | `src/screens/plaud/PlaudConnectScreen.tsx`                                       |
| Voice recorder device     | `app/plaud/[id].tsx`             | `src/screens/plaud/PlaudDeviceScreen.tsx`                                        |
| Shared file               | `app/shared.tsx`                 | `src/screens/shared/SharedScreen.tsx`                                            |

`app/signed-in.tsx` only redirects after sign-in, and `app/_layout.tsx` is the root layout.

Settings has nine groups, in this order: Server (`AccountSection`), Agents, Transcription, Clean-up, AI server, Upload,
Recording (the lock-screen start entry), Locked sync and Integrations. Each is a component in `src/screens/settings/`.

The watch has no screen in `app/`. Its apps are the native targets `targets/watch` (Apple Watch) and `targets/wear`
(Wear OS), and the lock-screen widget is `targets/lock-card`.

## Native modules

Local Expo modules live in `modules/`. `lock-card` records the microphone, natively on both platforms, and draws the
lock-screen card; expo-audio only plays recordings back. Don't record through expo-audio. The module's JavaScript
side is read through `lockCardNative()`. See docs/lock-screen-card.md for what it shows and how to check it on a phone. docs/watch-remote.md covers the watch apps built on it and their device checks.
See docs/lock-screen-start.md for starting a recording from the lock screen and how to check it on a phone. The opt-in Record app-list entry for side-key shortcuts is described under [Buttons and shortcuts](../../docs/lock-screen-start.md#buttons-and-shortcuts).

## Expo project

`app.json` has no `owner` or `extra.eas.projectId` yet. `eas init` writes both, as part of the one-time setup in
docs/mobile-release.md. A fork that builds on its own EAS account runs `eas init` to replace them.

## Tests

The app has two test runners.

- Vitest runs pure modules (`src/**/*.test.ts`) in Node, with no React Native.
- Jest (`jest-expo`, React Native Testing Library) runs screens (`src/**/*.spec.tsx`), with a 15 s timeout.
  `src/routes.spec.tsx` renders every route file alone with `renderRouter` and asserts each screen's root test id.
- `app/` holds only route files, and `src/layout.test.ts` checks that. Screens live in `src/screens/<area>/`. Every
  screen's root view carries its id from `src/screens/screenTestIds.ts`.
- Only test files and `jest.setup.ts` may import `src/test-support/`. ESLint enforces this, and `src/lint.test.ts`
  tests the rule.
- `jest.setup.ts` fakes every native module the app uses. Specs configure a fake with `jest.mocked(...)` and don't
  edit `jest.setup.ts`. When you add a native module, add its fake there too.
