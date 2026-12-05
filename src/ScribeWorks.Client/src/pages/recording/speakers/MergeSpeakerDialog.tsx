import { testIds } from './testIds';

// TODO: the merge dialog. The close button stands in until it has its own.
export function MergeSpeakerDialog({
  speakerId,
  onClose,
}: {
  speakerId: string;
  onClose: () => void;
}) {
  return (
    <div data-testid={testIds.mergeDialog} data-speaker-id={speakerId}>
      <button type="button" data-testid={testIds.placeholderClose} onClick={onClose}>
        Close
      </button>
    </div>
  );
}
