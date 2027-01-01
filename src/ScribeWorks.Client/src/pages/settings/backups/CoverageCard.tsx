import type { BackupCoverageView } from '../../../api/backupsTypes';

// What a backup holds and leaves out. The rows are the server's; the sentence under them never changes.
export function CoverageCard({ coverage }: { coverage: BackupCoverageView[] }) {
  return (
    <section
      aria-labelledby="backups-coverage-title"
      data-testid="backups-coverage"
      className="panel grid gap-3 p-4 text-meta"
    >
      <h3 id="backups-coverage-title" className="text-base font-bold text-ink">
        What a backup holds
      </h3>
      <ul className="grid gap-4 @min-[640px]:gap-2">
        {coverage.map((row) => (
          <li
            key={row.name}
            className="grid justify-items-start gap-1 @min-[640px]:grid-cols-[130px_110px_minmax(0,1fr)] @min-[640px]:gap-3"
          >
            <b className="text-ink">{row.name}</b>
            <span>
              <span
                className={`whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${row.included ? 'bg-ok-soft text-ok' : 'border border-edge bg-ground text-ink-muted'}`}
              >
                {row.included ? 'Included' : 'Not included'}
              </span>
            </span>
            <span className="text-ink-dim">{row.text}</span>
          </li>
        ))}
      </ul>
      <p className="text-ink-muted">
        Speech models, environment settings and anything still only on a phone are never in a
        backup.
      </p>
    </section>
  );
}
