import { modeLabelFor } from '../../core/cleanup/modeLabel';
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
  // A mode this build doesn't know shows the server's label; an open-in it doesn't know has no words here.
  const mode =
    settings.defaultMode === 'unknown'
      ? (modeLabelFor(settings.modes, 'unknown') ?? null)
      : (modeLabelFor(settings.modes, settings.defaultMode) ?? 'Light');
  const opens =
    settings.openIn === 'unknown' ? null : `opens ${settings.openIn === 'clean' ? 'Clean' : 'Raw'}`;
  return [mode, opens].filter(Boolean).join(' · ') || 'On';
}
