import { testIds } from './testIds';

// TODO: the naming dialog. The close button stands in until it has its own.
export function NameSpeakerDialog({
  speakerId,
  onClose,
}: {
  speakerId: string;
  onClose: () => void;
}) {
  return (
    <div data-testid={testIds.nameDialog} data-speaker-id={speakerId}>
      <button type="button" data-testid={testIds.placeholderClose} onClick={onClose}>
        Close
      </button>
    </div>
  );
}
