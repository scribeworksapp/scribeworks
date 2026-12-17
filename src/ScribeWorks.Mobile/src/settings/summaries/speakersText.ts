import type { VoiceProfileState } from '../../core/voice/types';

const voiceParts: Record<VoiceProfileState, string | null> = {
  ready: 'your voice set up',
  none: 'no voice yet',
  off: null,
  needs_consent: 'your voice needs signing again',
  needs_remake: 'your voice needs making again',
  unknown: null,
};

// "On this phone · no voice yet". `voice` is null until the voice page has loaded, or when it failed to load.
export function speakersSummaryText(onPhone: boolean, voice: VoiceProfileState | null): string {
  const where = onPhone ? 'On this phone' : 'On your server';
  const part = voice ? voiceParts[voice] : null;
  return part ? `${where} · ${part}` : where;
}
