import { testIds } from './testIds';

// TODO: the toast with Undo and its 10 second timer. The dismiss button stands in until it has its own.
export function UndoMergeToast({ speakerId, onDone }: { speakerId: string; onDone: () => void }) {
  return (
    <div data-testid={testIds.undoMergeToast} data-speaker-id={speakerId}>
      <button type="button" data-testid={testIds.placeholderClose} onClick={onDone}>
        Dismiss
      </button>
    </div>
  );
}
