import type { RecordingPage } from '../../../api/recordingsTypes';
import type { SummaryCard as SummaryCardView } from '../../../api/summaryTypes';
import { SpeakerActionsContext } from '../speakers/SpeakerActions';
import { SummaryCardStory } from './SummaryCardStory';

const nothing = () => undefined;

// The card inside the speakers' context, as the recording page has it, for component tests.
export function SummaryOwnersStory({
  card,
  recording,
}: {
  card: SummaryCardView;
  recording: RecordingPage;
}) {
  return (
    <SpeakerActionsContext.Provider
      value={{
        recording,
        currentMs: 0,
        apply: nothing,
        openName: nothing,
        openMerge: nothing,
        merged: nothing,
        seek: nothing,
        playClip: nothing,
      }}
    >
      <SummaryCardStory initial={card} recordingId="rec-1" onSeek={nothing} />
    </SpeakerActionsContext.Provider>
  );
}
