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

## Expo project

`app.json` has no `owner` or `extra.eas.projectId` yet. `eas init` writes both, as part of the one-time setup in
docs/mobile-release.md. A fork that builds on its own EAS account runs `eas init` to replace them.

## Tests

The app has two test runners.

- Vitest runs pure modules (`src/**/*.test.ts`) in Node, with no React Native.
- Jest (`jest-expo`, React Native Testing Library) runs screens (`src/**/*.spec.tsx`), with a 15 s timeout.
  `src/app.spec.tsx` renders the real `app/` routes with `renderRouter`.
- `app/` holds only route files, and `src/layout.test.ts` checks that. Screens live in `src/screens/<screen>/`, and
  each route file re-exports its screen. Specs assert test ids from each screen's `testIds.ts`.
- Only test files and `jest.setup.ts` may import `src/test-support/`. ESLint enforces this, and `src/lint.test.ts`
  tests the rule.
- `jest.setup.ts` fakes every native module the app uses. When you add a native module, add its fake there too.
