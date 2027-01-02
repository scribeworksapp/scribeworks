import { useState } from 'react';
import { track } from '../../findings/track';
import type { CleanupView } from '../../api/cleanupTypes';
import { recordingApi } from '../../api/recording';
import { DownloadIcon } from '../../components/icons';
import { summaryApi } from '../../api/summary';
import type { SummaryCard, SummaryDownloadFormat } from '../../api/summaryTypes';
import { CleanupDownloads } from './cleanup/CleanupDownloads';

const speakerNote = 'with speaker names';

const summaryRows: [SummaryDownloadFormat, string][] = [
  ['md', 'Summary .md'],
  ['txt', 'Summary .txt'],
  ['both', 'Both .md'],
];

type Props = {
  id: string;
  cleanup: CleanupView;
  // Audio is offered only when it exists and the person may download it (D7).
  hasAudio: boolean;
  canDownloadAudio: boolean;
  // The transcript files carry speaker names once speakers are found.
  withSpeakerNames: boolean;
  // A download that may have lost access: the page re-reads itself and shows S20 on a 404.
  onDownload?: () => void;
};

// summary is the live card, null for a viewer; its download rows show only when it is ready.
type MenuProps = Props & { summary: SummaryCard | null };

export function DownloadMenu({
  id,
  cleanup,
  hasAudio,
  canDownloadAudio,
  withSpeakerNames,
  onDownload,
  summary,
}: MenuProps) {
  const [open, setOpen] = useState(false);
  const downloaded = (what: string, format?: string) => {
    track('recording.downloaded', { what, format });
    onDownload?.();
  };
  const item = 'block rounded-md px-3 py-1.5 text-sm text-ink hover:bg-signal-soft';
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="inline-flex items-center gap-2 rounded-lg border border-edge-strong bg-panel px-3 py-2 text-sm font-bold text-ink"
      >
        <DownloadIcon size={16} />
        {canDownloadAudio ? 'Download' : 'Download transcript'} ▾
      </button>
      {open && (
        <div role="menu" className="panel absolute right-0 z-10 mt-1 grid min-w-44 p-1 shadow-lg">
          {hasAudio && canDownloadAudio && (
            <a
              role="menuitem"
              className={item}
              href={recordingApi.audioDownloadUrl(id)}
              download
              onClick={() => downloaded('audio')}
            >
              Audio
            </a>
          )}
          <CleanupDownloads
            recordingId={id}
            cleanup={cleanup}
            variant="menu"
            onDownload={onDownload}
          />
          {withSpeakerNames && <p className="px-3 py-1 text-meta text-ink-muted">{speakerNote}</p>}
          {summary?.state === 'ready' &&
            summaryRows.map(([format, label]) => (
              <a
                key={format}
                role="menuitem"
                className={item}
                href={summaryApi.downloadUrl(id, format)}
                download
                onClick={() => downloaded('summary', format)}
              >
                {label}
              </a>
            ))}
        </div>
      )}
    </div>
  );
}

// The mock-up's DOWNLOAD card: the same links as the menu, laid out as rows. summary is null for a viewer.
export function DownloadCard({
  id,
  cleanup,
  hasAudio,
  canDownloadAudio,
  withSpeakerNames,
  onDownload,
  summary,
}: MenuProps) {
  const link = 'font-semibold text-signal-text';
  const downloaded = (what: string, format?: string) => {
    track('recording.downloaded', { what, format });
    onDownload?.();
  };
  return (
    <section aria-label="Download" className="panel p-4">
      <h2 className="text-xs font-bold tracking-widest text-ink-muted uppercase">Download</h2>
      <dl className="mt-3 grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 text-sm">
        {canDownloadAudio && hasAudio && (
          <>
            <dt className="text-ink-muted">Audio</dt>
            <dd>
              <a
                className={link}
                href={recordingApi.audioDownloadUrl(id)}
                download
                onClick={() => downloaded('audio')}
              >
                Audio file
              </a>
            </dd>
          </>
        )}
        {!canDownloadAudio && (
          <>
            <dt className="text-ink-muted">Audio</dt>
            <dd className="text-ink-faint">Only the owner</dd>
          </>
        )}
        <CleanupDownloads
          recordingId={id}
          cleanup={cleanup}
          variant="card"
          onDownload={onDownload}
        />
        {withSpeakerNames && (
          <>
            <dt />
            <dd className="text-ink-muted">{speakerNote}</dd>
          </>
        )}
        {summary?.state === 'ready' && (
          <>
            <dt className="text-ink-muted">Summary</dt>
            <dd className="flex flex-wrap gap-x-2">
              {(['md', 'txt'] as const).map((format) => (
                <a
                  key={format}
                  className={link}
                  href={summaryApi.downloadUrl(id, format)}
                  download
                  onClick={() => downloaded('summary', format)}
                >
                  .{format}
                </a>
              ))}
            </dd>
            <dt className="text-ink-muted">Both</dt>
            <dd className="text-ink-muted">
              <a
                className={link}
                href={summaryApi.downloadUrl(id, 'both')}
                download
                onClick={() => downloaded('summary', 'both')}
              >
                .md
              </a>{' '}
              summary, then transcript
            </dd>
          </>
        )}
      </dl>
    </section>
  );
}
