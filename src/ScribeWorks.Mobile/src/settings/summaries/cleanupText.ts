import type { CleanupSettingsView } from '../../core/cleanup/types';

// "Light · opens Clean", "Off", or "Not set up on your server" when the server has no AI provider. `settings` is null
// until it has loaded, or when it failed to load; the line is then the plain "Clean-up" rather than a guess.
export function cleanupSummaryText(
  settings: Pick<CleanupSettingsView, 'autoCleanUp' | 'defaultMode' | 'openIn' | 'modes'> | null,
  serverHasNoAi: boolean,
): string {
  if (serverHasNoAi) return 'Not set up on your server';
  if (!settings) return 'Clean-up';
  if (!settings.autoCleanUp) return 'Off';
  const mode = settings.modes.find((m) => m.id === settings.defaultMode)?.label ?? 'Light';
  return `${mode} · opens ${settings.openIn === 'clean' ? 'Clean' : 'Raw'}`;
}
