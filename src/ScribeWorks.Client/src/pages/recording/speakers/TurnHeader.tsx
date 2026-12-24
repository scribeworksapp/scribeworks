import type { SpeakerRow } from '../../../api/recordingsTypes';
import { IsThisYou } from './IsThisYou';
import { MatchChip } from './MatchChip';
import { SpeakerAvatar } from './SpeakerAvatar';
import { useSpeakerActions } from './SpeakerActions';
import { useLineSelection } from './LineSelection';
import { testIds } from './testIds';

// The avatar and name that start a turn. The avatar sits in the time column (above the time labels) and the name beside it, in the text column, as W6 draws it. For an owner, a speaker with no name yet is a button that opens the naming dialog; a viewer gets plain text.
// The Clean view has no tick boxes, so it passes checkboxes={false} to keep the header over its paragraphs.
export function TurnHeader({
  speaker,
  checkboxes = true,
}: {
  speaker: SpeakerRow | null;
  checkboxes?: boolean;
}) {
  const { recording, openName } = useSpeakerActions();
  const { enabled } = useLineSelection();
  if (speaker === null) return null;
  const name =
    speaker.name === null && recording.access === 'owner' ? (
      <button
        type="button"
        onClick={() => openName(speaker.id)}
        className="min-w-0 justify-self-start truncate text-left text-[13.5px] font-semibold italic text-ink-muted underline underline-offset-[3px]"
      >
        {speaker.label}
      </button>
    ) : (
      <span className="min-w-0 truncate text-[13.5px] font-semibold text-ink">{speaker.label}</span>
    );
  return (
    <div
      data-testid={testIds.turnHeader}
      data-speaker-id={speaker.id}
      className={`grid min-w-0 grid-cols-[5rem_minmax(0,1fr)] items-center gap-5 pr-3 pt-1 ${checkboxes && enabled ? 'pl-11' : 'pl-3'}`}
    >
      <SpeakerAvatar row={speaker} size="md" />
      {speaker.match === null ? (
        name
      ) : (
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {name}
          <MatchChip row={speaker} tip="right" />
          <IsThisYou row={speaker} />
        </div>
      )}
    </div>
  );
}
