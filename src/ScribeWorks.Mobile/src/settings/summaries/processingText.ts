import type { UploadSettingsValue } from '../../core/upload/UploadSettings';

// "When" is fixed at Right away: When to transcribe is a read-only row (D20).
export function processingSummaryText(
  settings: Pick<UploadSettingsValue, 'uploadAudio' | 'useMobileData'>,
): string {
  if (!settings.uploadAudio) return 'Right away · text only';
  return settings.useMobileData
    ? 'Right away · audio on mobile data'
    : 'Right away · audio on Wi-Fi';
}
