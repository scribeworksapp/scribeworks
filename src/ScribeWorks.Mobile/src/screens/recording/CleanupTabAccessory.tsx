import { CleanRawSwitch } from './cleanup/CleanRawSwitch';
import { hasCleanText } from './cleanup/cleanSegments';
import { CleanupStatus } from './cleanup/CleanupStatus';
import type { RecordingPage } from './recordingPage';

// The Clean/Raw switch and the clean-up status, on the Transcript tab.
export function CleanupTabAccessory({ page }: { page: RecordingPage }) {
  const { cleanup } = page;
  return (
    <>
      <CleanRawSwitch
        version={cleanup.version}
        hasCleanText={hasCleanText(cleanup.view)}
        onChange={cleanup.setVersion}
      />
      <CleanupStatus
        view={cleanup.view}
        onAction={(action) =>
          void cleanup.start(
            action.partIndex === null ? undefined : { partIndex: action.partIndex },
          )
        }
        onPickMode={() => page.openSheet('mode')}
        error={cleanup.startError}
      />
    </>
  );
}
