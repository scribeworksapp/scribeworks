import { RecordingScreen } from '../../../src/screens/recording/RecordingScreen';
import { DownloadFirstDialog } from '../../../src/screens/recording/server/DownloadFirstDialog';
import type { RecordingPage } from '../../../src/screens/recording/recordingPage';

// The recording page with the dialog open. Nothing on the page opens it yet, so the dialog is drawn open on a page that
// only has to say it is open.
const open = {
  downloadFirst: true,
  setDownloadFirst: () => undefined,
  transcribeOnPhone: async () => undefined,
} as unknown as RecordingPage;

export default function AgainDownloadScenario() {
  return (
    <>
      <RecordingScreen now={() => new Date(2026, 11, 5, 10, 48)} />
      <DownloadFirstDialog page={open} />
    </>
  );
}
