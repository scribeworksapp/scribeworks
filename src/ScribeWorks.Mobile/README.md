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

| Screen                 | Route file                      | Screen component                                                    |
| ---------------------- | ------------------------------- | ------------------------------------------------------------------- |
| Sign in                | `app/sign-in.tsx`               | `src/screens/signIn/SignInScreen.tsx`                               |
| Recordings (tab)       | `app/(tabs)/index.tsx`          | `src/screens/home/RecordingsScreen.tsx`                             |
| Record                 | `app/record.tsx`                | `src/screens/record/RecordScreen.tsx`                               |
| Recording              | `app/recording/[id].tsx`        | `src/screens/recording/RecordingScreen.tsx`                         |
| Shared recording       | `app/shared-recording/[id].tsx` | `src/screens/sharedRecording/SharedRecordingScreen.tsx`             |
| Sources (tab)          | `app/(tabs)/sources.tsx`        | `src/screens/sources/SourcesScreen.tsx`                             |
| Settings (tab)         | `app/(tabs)/settings.tsx`       | `src/screens/settings/SettingsScreen.tsx` (eight groups, see below) |
| Settings group         | `app/settings/[group].tsx`      | `src/screens/settings/GroupScreen.tsx`                              |
| Setup                  | `app/setup.tsx`                 | `src/screens/setup/SetupScreen.tsx`                                 |
| Voice profile          | `app/voice-profile.tsx`         | `src/screens/voice/VoiceProfileScreen.tsx`                          |
| Voice profile, reading | `app/voice-profile-read.tsx`    | `src/screens/voice/ReadPassageScreen.tsx`                           |
| Vocabulary             | `app/vocabulary.tsx`            | `src/screens/settings/VocabularyScreen.tsx`                         |
| Lock screen start      | `app/lock-screen-start.tsx`     | `src/screens/settings/LockStartScreen.tsx`                          |
| Buttons and shortcuts  | `app/buttons-and-shortcuts.tsx` | `src/screens/settings/ButtonsScreen.tsx`                            |
| Voice recorder connect | `app/plaud/connect.tsx`         | `src/screens/plaud/PlaudConnectScreen.tsx`                          |
| Voice recorder device  | `app/plaud/[id].tsx`            | `src/screens/plaud/PlaudDeviceScreen.tsx`                           |
| Shared file            | `app/shared.tsx`                | `src/screens/shared/SharedScreen.tsx`                               |

`app/signed-in.tsx` and `app/entra-signed-in.tsx` only redirect after sign-in (the second is the return from the
Microsoft sign-in), and `app/_layout.tsx` is the root layout.

Settings opens on a search box and the account card, then a list of eight groups, in this order: Languages &
transcription, Speakers & voice, Clean-up & summaries, Recording, Processing & upload, Connections, Account & server and
About & help. A group opens at `/settings/<group>`. `src/settings/registry.ts` says which section sits in which group
and under which header; each section is a component in `src/screens/settings/sections/`. First-run setup is the `setup`
route, started from `src/setup/`. See [docs/setup-and-settings.md](../../docs/setup-and-settings.md).

The watch has no screen in `app/`. Its apps are the native targets `targets/watch` (Apple Watch) and `targets/wear`
(Wear OS), and the lock-screen widget is `targets/lock-card`.

## Design system

The shared tokens, controls and motion live in `src/theme/` and are exported from its `index.ts`. Screens import from there and don't draw their own controls. Four ESLint rules enforce it:
`scribeworks/no-raw-pressable`, `no-raw-modal`, `no-raw-font-size` and `no-raw-haptics`. `src/guardRails.test.ts` fails
if any file carries an `eslint-disable scribeworks/` line.

- Tokens: `type` (caption 11 up to screen 22, plus the 44 mono `display` for the record timer), `space`, `radius`
  and `size` (element heights such as `listRow2` 58, `button` 44 and `miniPlayer` 56) replace numbers in styles.
  A number that isn't a token gets a one-line comment naming the mock-up it comes from. Chrome text (headers, pills,
  buttons, tab labels, chips) spreads `chromeText`, which caps font scaling at 1.2. Body and transcript text scale
  fully.
- Controls: `Tappable` is the one pressable. `Button`, `IconButton`, `Chip`, `ListRow`, `SettingsRow`, `Toggle`,
  `SheetRow` and `SheetOption` are built on it, so every tap shows a pressed state and can be `busy`, which blocks a
  second tap on a slow action. `Toggle` moves at once and rolls back if the server refuses; the screen reports the
  error with `useToast()`.
- Sheets: `BottomSheet` (`@gorhom/bottom-sheet`) replaces every React Native `Modal`. It closes by drag, backdrop
  tap and the Android back button, and it renders its body only while open. Alerts stay `Alert.alert`.
- Feedback: `useToast().show(text, { tone })` shows the one shared toast for 2.5 s. `StatusLine` says what the app
  is doing on one line with a thin bar. `Banner` is the single notice on a screen, and `pickBanner` chooses it: failed,
  then needs you, then suggestion, with the rest behind "+N". `StatePill`, `ProgressBar` and `FadeInRise` are the other
  animated pieces, and all of them follow Reduce Motion.
- Haptics: `useHaptics()` fires a tap; never import `expo-haptics` directly. It respects the Haptics switch in
  Settings › Recording, which is on until the person turns it off.
- Transitions: Each route is one of four kinds: drill-in (the platform push, native back and swipe back), task
  (slides up, closed with a ✕), tab-root (tabs cross-fade over 150 ms) and handoff (a redirect that draws nothing). A
  sheet isn't a route; it is `BottomSheet`. `src/navigation/routeRules.ts` lists every route file with its kind and
  header title, and the root layout builds each `Stack.Screen` from it. Add a new route there first. A screen's own
  `Stack.Screen` title wins over the table.
- Reduce Motion: `useReduceMotion()` is true when the phone asks for less motion. Pushes and slides become fades
  and the shared motion helpers skip movement.
- Parity: `design-parity/` renders each screen in a browser at 412 × 892 dp, 2×, light and dark, and compares it
  with a baseline PNG. Scenarios live in `design-parity/areas/<name>.ts`; flag one `fontScale13` to also shoot it at
  font scale 1.3. Run it in the CI image with `pnpm run design-parity:update -- -g "<scenario names>"` (retakes those
  baselines) or add `--check` to compare only. `--project=screens` runs the screenshots alone, in about three minutes.
- Stability: `design-parity/stability/` draws a screen at each value of something that changes while a person looks at
  it, and fails when a block around it moves. How to write one is at the top of `design-parity/stability.ts`. One
  sweep draws its screen many times on one page, so a scenario must set everything it needs in its seed: a value left
  in a module variable or a patched global carries over to the next one. Run one file with
  `pnpm run design-parity:update -- --check stability/<name>.spec.ts`.

Testing notes for the theme:

- The Jest fake for `react-native-reanimated` is `src/test-support/reanimatedFake.ts`. `jest.setup.ts` mocks the module
  with it, and `jest.config.js` maps `react-native-reanimated/mock` to it, so expo-router's testing library uses it too.
- `useHaptics()` and `useToast()` return the same object on every render, so effects can list them as dependencies.
- The `@gorhom/bottom-sheet` mock drops `BottomSheetView`'s `testID`. Specs find a sheet by its heading or contents.
- In the parity harness the sheet stub has no portal. Render a `BottomSheet` beside a `ScrollView` or an
  overflow-hidden card, never inside one.
- `RootStack` takes each route's header title from `routeRules`.

The device checks for all of this are in [docs/phone-design-checks.md](../../docs/phone-design-checks.md).

## Native modules

Local Expo modules live in `modules/`. `lock-card` records the microphone, natively on both platforms, and draws the
lock-screen card; expo-audio only plays recordings back. Don't record through expo-audio. The module's JavaScript
side is read through `lockCardNative()`. See docs/lock-screen-card.md for what it shows and how to check it on a phone. docs/watch-remote.md covers the watch apps built on it and their device checks.
See docs/lock-screen-start.md for starting a recording from the lock screen and how to check it on a phone. The opt-in Record app-list entry for side-key shortcuts is described under [Buttons and shortcuts](../../docs/lock-screen-start.md#buttons-and-shortcuts).

## Expo project

`app.json` has an `owner` and an `extra.eas.projectId`, which `eas init` wrote. A fork that builds on its own EAS
account runs `eas init` to replace them. The one-time setup is in docs/mobile-release.md.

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
