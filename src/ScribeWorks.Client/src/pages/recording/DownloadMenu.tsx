import { useState } from 'react';
import { recordingApi } from '../../api/recording';
import { DownloadIcon } from '../../components/icons';
import type { TranscriptFormat } from '../../api/recordingsTypes';

const formats: TranscriptFormat[] = ['txt', 'md', 'srt', 'vtt'];

const speakerNote = 'with speaker names';

export function DownloadMenu({
  id,
  hasAudio,
  withSpeakerNames,
}: {
  id: string;
  hasAudio: boolean;
  withSpeakerNames: boolean;
}) {
  const [open, setOpen] = useState(false);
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
        Download ▾
      </button>
      {open && (
        <div role="menu" className="panel absolute right-0 z-10 mt-1 grid min-w-44 p-1 shadow-lg">
          {hasAudio && (
            <a role="menuitem" className={item} href={recordingApi.audioDownloadUrl(id)} download>
              Audio
            </a>
          )}
          {formats.map((format) => (
            <a
              key={format}
              role="menuitem"
              className={item}
              href={recordingApi.transcriptUrl(id, format)}
              download
            >
              Transcript .{format}
            </a>
          ))}
          {withSpeakerNames && <p className="px-3 py-1 text-meta text-ink-muted">{speakerNote}</p>}
        </div>
      )}
    </div>
  );
}

// The mock-up's DOWNLOAD card: the same links as the menu, laid out as rows.
export function DownloadCard({
  id,
  hasAudio,
  withSpeakerNames,
}: {
  id: string;
  hasAudio: boolean;
  withSpeakerNames: boolean;
}) {
  const link = 'font-semibold text-signal-text';
  return (
    <section aria-label="Download" className="panel p-4">
      <h2 className="text-xs font-bold tracking-widest text-ink-muted uppercase">Download</h2>
      <dl className="mt-3 grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 text-sm">
        {hasAudio && (
          <>
            <dt className="text-ink-muted">Audio</dt>
            <dd>
              <a className={link} href={recordingApi.audioDownloadUrl(id)} download>
                Audio file
              </a>
            </dd>
          </>
        )}
        <dt className="text-ink-muted">Transcript</dt>
        <dd className="flex flex-wrap gap-x-2">
          {formats.map((format) => (
            <a key={format} className={link} href={recordingApi.transcriptUrl(id, format)} download>
              .{format}
            </a>
          ))}
        </dd>
        {withSpeakerNames && (
          <>
            <dt />
            <dd className="text-ink-muted">{speakerNote}</dd>
          </>
        )}
      </dl>
    </section>
  );
}
