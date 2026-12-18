import type { RecordingPage } from '../recordingPage';

// Shown when someone picks "Transcribe on this phone" and the phone's speech model is not downloaded yet (D14): it offers to
// download first. Open while page.downloadFirst is true; page.setDownloadFirst(false) closes it.
// TODO: draw the dialog (P9) and start the model download; until then it draws nothing.
export function DownloadFirstDialog(props: { page: RecordingPage }) {
  void props;
  return null;
}
