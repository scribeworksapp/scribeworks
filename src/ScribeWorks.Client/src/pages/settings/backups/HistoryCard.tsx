import type { BackupRunState, BackupRunView } from '../../../api/backupsTypes';

const TONES: Record<BackupRunState, string> = {
  running: 'bg-info-soft text-info',
  succeeded: 'bg-ok-soft text-ok',
  failed: 'bg-danger-soft text-danger',
  removed: 'border border-edge bg-ground text-ink-muted',
};
const TH =
  'whitespace-nowrap bg-ground p-2 text-left text-xs font-bold uppercase tracking-[0.04em] text-ink-muted';
const TD = 'border-t border-edge p-2 align-top';
const NUMBER = `${TD} whitespace-nowrap text-right font-mono`;

// The newest runs, as the server words them.
export function HistoryCard({ history }: { history: BackupRunView[] }) {
  return (
    <section
      aria-labelledby="backups-history-title"
      data-testid="backups-history"
      className="panel grid min-w-0 gap-3 p-4 text-meta"
    >
      <h3 id="backups-history-title" className="text-base font-bold text-ink">
        History
      </h3>
      {history.length === 0 ? (
        <p className="text-ink-muted">No backups yet.</p>
      ) : (
        <div
          className="relative overflow-x-auto rounded-panel border border-edge"
          data-testid="backups-history-scroll"
        >
          <table aria-labelledby="backups-history-title" className="w-full min-w-[720px] text-meta">
            <thead>
              <tr>
                <th scope="col" className={TH}>
                  Started
                </th>
                <th scope="col" className={TH}>
                  Result
                </th>
                <th scope="col" className={TH}>
                  Took
                </th>
                <th scope="col" className={`${TH} text-right`}>
                  Database
                </th>
                <th scope="col" className={`${TH} text-right`}>
                  Audio copied
                </th>
                <th scope="col" className={`${TH} text-right`}>
                  Passphrase
                </th>
              </tr>
            </thead>
            <tbody>
              {history.map((run) => (
                <tr
                  key={run.id}
                  className={run.state === 'removed' ? 'text-ink-muted' : 'text-ink'}
                >
                  <td className={`${TD} whitespace-nowrap`}>
                    {run.startedLabel}
                    <span className="block text-xs text-ink-muted">{run.byLabel}</span>
                  </td>
                  <td className={`${TD} min-w-56`}>
                    <span
                      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-bold ${TONES[run.state]}`}
                    >
                      {run.stateLabel}
                    </span>
                    {run.note && (
                      <span className="block text-xs text-ink-muted [overflow-wrap:anywhere]">
                        {run.note}
                      </span>
                    )}
                  </td>
                  <td className={`${TD} whitespace-nowrap`}>{run.tookLabel}</td>
                  <td className={NUMBER}>{run.databaseLabel}</td>
                  <td className={NUMBER}>{run.audioLabel}</td>
                  <td className={NUMBER}>{run.passphraseLabel}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
