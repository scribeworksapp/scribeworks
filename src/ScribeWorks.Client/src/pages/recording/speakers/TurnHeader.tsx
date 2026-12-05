import type { SpeakerRow } from '../../../api/recordingsTypes';

// TODO: the avatar and name that start a turn. Nothing shows until then.
export function TurnHeader({ speaker }: { speaker: SpeakerRow | null }) {
  void speaker;
  return null;
}
