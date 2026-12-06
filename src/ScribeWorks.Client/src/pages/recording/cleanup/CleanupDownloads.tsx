import { recordingApi } from '../../../api/recording';
import type { CleanupView } from '../../../api/cleanupTypes';
import type { TranscriptFormat } from '../../../api/recordingsTypes';
import { cleanupTestIds } from './testIds';

const formats: TranscriptFormat[] = ['txt', 'md', 'srt', 'vtt'];

export type CleanupDownloadsProps = {
  recordingId: string;
  cleanup: CleanupView;
  variant: 'menu' | 'card';
  // A download that may have lost access: the page re-reads itself and shows S20 on a 404.
  onDownload?: () => void;
};

// The transcript rows of the download menu (menuitems) and of the Download card (a row of links).
// TODO: offer the clean transcript beside the raw one when cleanup has clean text, and name the raw rows "Raw".
export function CleanupDownloads({ recordingId, variant, onDownload }: CleanupDownloadsProps) {
  if (variant === 'menu') {
    return (
      <div data-testid={cleanupTestIds.downloads} className="contents">
        {formats.map((format) => (
          <a
            key={format}
            role="menuitem"
            className="block rounded-md px-3 py-1.5 text-sm text-ink hover:bg-signal-soft"
            href={recordingApi.transcriptUrl(recordingId, format, 'raw')}
            download
            onClick={onDownload}
          >
            Transcript .{format}
          </a>
        ))}
      </div>
    );
  }
  return (
    <div data-testid={cleanupTestIds.downloads} className="contents">
      <dt className="text-ink-muted">Transcript</dt>
      <dd className="flex flex-wrap gap-x-2">
        {formats.map((format) => (
          <a
            key={format}
            className="font-semibold text-signal-text"
            href={recordingApi.transcriptUrl(recordingId, format, 'raw')}
            download
            onClick={onDownload}
          >
            .{format}
          </a>
        ))}
      </dd>
    </div>
  );
}
