import { useState } from 'react';
import { recordingApi } from '../../api/recording';
import type { TranscriptFormat } from '../../api/recordingsTypes';

const formats: TranscriptFormat[] = ['txt', 'md', 'srt', 'vtt'];

export function DownloadMenu({ id, hasAudio }: { id: string; hasAudio: boolean }) {
  const [open, setOpen] = useState(false);
  const item = 'block rounded-md px-3 py-1.5 text-sm text-ink hover:bg-signal-soft';
  return (
    <div className="relative">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
        className="rounded-lg border border-edge-strong bg-panel px-3 py-2 text-sm font-semibold text-ink"
      >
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
        </div>
      )}
    </div>
  );
}
