# ScribeWorks app

The ScribeWorks phone app (Expo, expo-router, TypeScript), package `scribe-works-mobile` in the pnpm workspace at
`src/`. Local development uses a development build, never Expo Go; release builds are made on EAS.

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

`expo prebuild` rewrites the `android` and `ios` scripts in `package.json`. Do not commit that change, nor `android/`
or `ios/`: `git checkout -- package.json` after a prebuild.

The release build is made on EAS by the Mobile release workflow, see [docs/mobile-release.md](../../docs/mobile-release.md).

## Expo project

`app.json` has no `owner` or `extra.eas.projectId` yet: `eas init` writes both (docs/mobile-release.md, one-time
setup). A fork that builds on its own EAS account runs `eas init` to replace them.

## Tests: two runners

- **Vitest** runs pure modules (`src/**/*.test.ts`) in Node, with no React Native.
- **Jest** (`jest-expo`, React Native Testing Library) runs screens (`src/**/*.spec.tsx`), with a 15 s timeout.
  `src/app.spec.tsx` renders the real `app/` routes with `renderRouter`.
- `app/` holds only route files (`src/layout.test.ts`); screens live in `src/screens/<screen>/` and the route file
  re-exports them. Specs assert test ids from each screen's `testIds.ts`.
- Only test files and `jest.setup.ts` import `src/test-support/` (ESLint enforces it, `src/lint.test.ts`).
- `jest.setup.ts` fakes every native module the app uses. A native module added later gets its fake there.
