// The version line Home shows under the name: "Version 1.2.3", or "Version unknown" when the config has none.
export function versionLabel(version: string | undefined): string {
  return `Version ${version?.trim() || 'unknown'}`;
}
