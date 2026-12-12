import Constants from 'expo-constants';
import type { GroupSummary } from '../registry';

export const REPO_URL = 'https://github.com/scribeworksapp/scribeworks';

// The app's version and, when the build reports one, its build number ("0.0.31", "12").
export function appVersion(): { version: string; build: string | null } {
  return {
    version: Constants.expoConfig?.version ?? 'unknown',
    build: Constants.nativeBuildVersion ?? null,
  };
}

// "0.0.31 (12)", or just "0.0.31" when there is no build number.
export function versionWithBuild(): string {
  const { version, build } = appVersion();
  return build ? `${version} (${build})` : version;
}

export function aboutSummaryText(version: string): string {
  return `Version ${version} · run setup again`;
}

// About & help never needs action: it holds the version, the guides and Run setup again.
export function useAboutSummary(): GroupSummary {
  return { text: aboutSummaryText(appVersion().version), needsAction: false };
}
