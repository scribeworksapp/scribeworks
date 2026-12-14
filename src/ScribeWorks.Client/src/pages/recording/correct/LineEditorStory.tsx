import { useEffect } from 'react';
import type { CorrectionViewName } from '../../../api/correctionsTypes';
import type { RecordingPage } from '../../../api/recordingsTypes';
import { SpeakerActionsContext } from '../speakers/SpeakerActions';
import { CorrectingProvider, useCorrecting } from './CorrectingContext';
import { LineEditor } from './LineEditor';

declare global {
  interface Window {
    // What the editor did, in order: 'play:<start>-<end>', 'saved:<correctionId>', 'page:<recording id>'.
    lineEvents?: string[];
    // The `removed` flag each save was announced with.
    lineRemoved?: boolean[];
  }
}

const log = (event: string) => (window.lineEvents ??= []).push(event);

function Opener({ index, start, end }: { index: number; start: number; end: number }) {
  const { startFromSelection } = useCorrecting();
  useEffect(() => startFromSelection(index, start, end), [startFromSelection, index, start, end]);
  return null;
}

function Saved() {
  const { onSaved } = useCorrecting();
  useEffect(
    () =>
      onSaved((result, saved) => {
        log(`saved:${result.correctionId}`);
        (window.lineRemoved ??= []).push(saved.removed);
      }),
    [onSaved],
  );
  return null;
}

// One line with its editor open on a selection, inside the contexts the recording page gives it, for component tests.
export function LineEditorStory({
  recording,
  index,
  view,
  text,
  start,
  end,
  clickable,
}: {
  recording: RecordingPage;
  index: number;
  view: CorrectionViewName;
  text: string;
  start: number;
  end: number;
  // Wraps the line in an element that logs 'row-click', as the raw view's row seeks on a click.
  clickable?: boolean;
}) {
  const nothing = () => undefined;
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
        playClip: (from, to) => log(`play:${from}-${to}`),
      }}
    >
      <CorrectingProvider
        canCorrect
        waitLabel={null}
        view={view}
        replacePage={(page) => log(`page:${page.id}`)}
      >
        <Opener index={index} start={start} end={end} />
        <Saved />
        <div onClick={clickable ? () => log('row-click') : undefined}>
          <LineEditor index={index} view={view} text={text}>
            <span data-testid="plain-line">{text}</span>
          </LineEditor>
        </div>
      </CorrectingProvider>
    </SpeakerActionsContext.Provider>
  );
}
