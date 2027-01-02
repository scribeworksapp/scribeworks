import { track } from '../../../findings/track';
import { recordingApi } from '../../../api/recording';
import type { CleanupView, TranscriptVersion } from '../../../api/cleanupTypes';
import type { TranscriptFormat } from '../../../api/recordingsTypes';
import { cleanupTestIds } from './testIds';

const cleanFormats: TranscriptFormat[] = ['txt', 'md', 'srt', 'vtt'];
const rawFormats: TranscriptFormat[] = ['txt', 'srt', 'vtt'];

export type CleanupDownloadsProps = {
  recordingId: string;
  cleanup: CleanupView;
  variant: 'menu' | 'card';
  // A download that may have lost access: the page re-reads itself and shows S20 on a 404.
  onDownload?: () => void;
};

type Group = { name: 'Clean' | 'Raw'; version: TranscriptVersion; formats: TranscriptFormat[] };

// The transcript rows of the download menu (menuitems) and of the Download card (a row of links): Clean .txt .md
// .srt .vtt when there is clean text, then Raw .txt .srt .vtt (C-CL5).
export function CleanupDownloads({
  recordingId,
  cleanup,
  variant,
  onDownload,
}: CleanupDownloadsProps) {
  const hasCleanText = cleanup.state === 'ready' || cleanup.state === 'partial';
  const groups: Group[] = [
    ...(hasCleanText
      ? [{ name: 'Clean', version: 'clean', formats: cleanFormats } satisfies Group]
      : []),
    { name: 'Raw', version: 'raw', formats: rawFormats },
  ];
  const downloaded = (format: TranscriptFormat) => {
    track('recording.downloaded', { what: 'transcript', format });
    onDownload?.();
  };
  return (
    <div data-testid={cleanupTestIds.downloads} className="contents">
      {groups.map((group) =>
        variant === 'menu' ? (
          group.formats.map((format) => (
            <a
              key={`${group.name}${format}`}
              role="menuitem"
              className="block rounded-md px-3 py-1.5 text-sm text-ink hover:bg-signal-soft"
              href={recordingApi.transcriptUrl(recordingId, format, group.version)}
              download
              onClick={() => downloaded(format)}
            >
              {group.name} .{format}
            </a>
          ))
        ) : (
          <div key={group.name} className="contents">
            <dt className="text-ink-muted">{group.name}</dt>
            <dd className="flex flex-wrap gap-x-2">
              {group.formats.map((format) => (
                <a
                  key={format}
                  className="font-semibold text-signal-text"
                  href={recordingApi.transcriptUrl(recordingId, format, group.version)}
                  download
                  onClick={() => downloaded(format)}
                >
                  .{format}
                </a>
              ))}
            </dd>
          </div>
        ),
      )}
    </div>
  );
}
