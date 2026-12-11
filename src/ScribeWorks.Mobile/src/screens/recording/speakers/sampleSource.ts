import type { NameSpeakerSheetProps } from './NameSpeakerSheet';

export type SampleSource = string | { uri: string; headers: Record<string, string> };

// Where a sample plays from: the phone's own copy first, otherwise the server's audio with the person's sign-in.
// Null when there is neither, and the sheet hides Play.
export function sampleSource(
  audio: NameSpeakerSheetProps['audio'],
  headers: Record<string, string>,
): SampleSource | null {
  if (audio.localUri) return audio.localUri;
  if (audio.remoteUrl) return { uri: audio.remoteUrl, headers };
  return null;
}
