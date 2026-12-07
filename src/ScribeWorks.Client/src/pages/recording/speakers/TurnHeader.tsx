import type { SpeakerRow } from '../../../api/recordingsTypes';
import { SpeakerAvatar } from './SpeakerAvatar';
import { useSpeakerActions } from './SpeakerActions';
import { testIds } from './testIds';

// The avatar and name that start a turn. For an owner, a speaker with no name yet is a button that opens the naming dialog; a viewer gets plain text.
export function TurnHeader({ speaker }: { speaker: SpeakerRow | null }) {
  const { recording, openName } = useSpeakerActions();
  if (speaker === null) return null;
  return (
    <div
      data-testid={testIds.turnHeader}
      data-speaker-id={speaker.id}
      className="flex min-w-0 items-center gap-2 px-3 pt-1"
    >
      <SpeakerAvatar row={speaker} size="md" />
      {speaker.name === null && recording.access === 'owner' ? (
        <button
          type="button"
          onClick={() => openName(speaker.id)}
          className="min-w-0 truncate text-[13.5px] font-semibold italic text-ink-muted underline underline-offset-[3px]"
        >
          {speaker.label}
        </button>
      ) : (
        <span className="min-w-0 truncate text-[13.5px] font-semibold text-ink">
          {speaker.label}
        </span>
      )}
    </div>
  );
}
