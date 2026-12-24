export const APP_VERSION_HEADER = 'X-App-Version';

// K7: the header that tells the server which app build is calling. Nothing when the build can't say ("unknown" is what
// the About row shows then), so the server never logs a made-up value.
export function appVersionHeader(version?: string | null): Record<string, string> {
  if (!version || version === 'unknown') return {};
  return { [APP_VERSION_HEADER]: version };
}
