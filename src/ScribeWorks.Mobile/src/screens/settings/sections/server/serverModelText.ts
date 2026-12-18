import type {
  SpeechModelOption,
  TranscriptionOptions,
} from '../../../../core/transcription/TranscriptionApi';

export const switchTitle = 'Transcribe on your server';
export const switchDescription = 'Bigger models, and no battery used for transcribing';
export const switchHint =
  'Your server transcribes new recordings instead of this phone. Every recording is sent to your server.';
export const saveFailed = "Couldn't save that. Try again.";
export const pickTitle = 'Pick a model';
export const pickDescription = 'Until you do, recordings are transcribed on this phone.';

// Why the switch is greyed, in the server's words when it gave some, and what happens to recordings meanwhile.
export function offText(offLabel: string | null | undefined): string {
  return `${offLabel ?? "Your server's admin turned this off."} Recordings are transcribed on this phone.`;
}

// Why the model in use isn't the one the person picked, or null when it is, or they never picked one. Said in the server's
// own words: its model names, and whether it offers cloud models at all.
export function modelNote(
  options: TranscriptionOptions,
  picked: string | null,
  chosen: SpeechModelOption,
): string | null {
  if (!picked || picked === chosen.ref) return null;
  const pickedModel = options.models.find((m) => m.ref === picked);
  if (pickedModel?.needsConsent) {
    const to = pickedModel.providerName ? ` to ${pickedModel.providerName}` : '';
    return `${pickedModel.name} needs your OK to send audio${to}`;
  }
  if (picked.startsWith('cloud/') && !options.models.some((m) => m.where === 'cloud')) {
    return 'Cloud models are turned off on your server';
  }
  return "The model you picked isn't offered any more";
}

// The line under the model's name: what the server says about it, or why it isn't the one that was picked.
export function modelDescription(
  options: TranscriptionOptions,
  picked: string | null,
  chosen: SpeechModelOption,
): string {
  const note = modelNote(options, picked, chosen);
  if (note) return `${chosen.isDefault ? "Your server's default. " : ''}${note}`;
  return chosen.isDefault ? `${chosen.detailLabel} · your server's default` : chosen.detailLabel;
}

// Where the audio goes, said under the card while the server is in use.
export function audioNote(options: TranscriptionOptions, chosen: SpeechModelOption): string {
  const sent =
    chosen.where === 'cloud' && chosen.providerName
      ? ` It is then sent on to ${chosen.providerName}${chosen.providerHost ? ` (${chosen.providerHost})` : ''}.`
      : '';
  return `Every recording's audio goes to ${options.serverHost} to be transcribed, even with Upload audio off.${sent} Your server's admin chooses which models you can pick.`;
}
