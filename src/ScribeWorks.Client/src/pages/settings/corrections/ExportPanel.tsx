import { exportUrl } from '../../../api/adminCorrections';
import { DownloadIcon } from '../../../components/icons';

// W16: the export of corrected lines for testing and training. The summary is the server's own label; the link follows
// the period on the page.
export function ExportPanel({ summaryLabel, days }: { summaryLabel: string; days: number }) {
  return (
    <div className="panel grid gap-3 p-4" data-testid="corrections-export">
      <div className="flex items-center justify-between gap-4">
        <span className="grid gap-0.5">
          <b className="text-ink">Export for testing and training</b>
          <span className="text-meta text-ink-muted">{summaryLabel}</span>
        </span>
        <a className="btn-ghost shrink-0 gap-1.5 no-underline" href={exportUrl(days)} download>
          <DownloadIcon size={16} />
          Export .zip
        </a>
      </div>
      <p className="text-meta text-ink-muted">
        Each line has its audio, the words as first written, the corrected words, the language and
        the speech model. The file has people's voices in it, so keep it somewhere safe.
      </p>
    </div>
  );
}
