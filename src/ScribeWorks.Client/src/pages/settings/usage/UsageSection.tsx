import { useEffect, useState } from 'react';
import { usageApi } from '../../../api/usage';
import type { UsageView } from '../../../api/usageTypes';
import type { SectionProps } from '../../SettingsPage';

// Settings > Usage (W14): month bars, cards, by task and, for admins, by person. Every figure is a server label.
export function UsageSection(props: SectionProps) {
  void props;
  const [month, setMonth] = useState<string | undefined>(undefined);
  const [view, setView] = useState<UsageView | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);

  // Latest wins: the cleanup marks an older request stale, so its late answer never overwrites a newer one.
  useEffect(() => {
    let live = true;
    usageApi.get(month).then(
      (next) => {
        if (!live) return;
        setView(next);
        setFailed(false);
      },
      () => {
        if (live) setFailed(true);
      },
    );
    return () => {
      live = false;
    };
  }, [month, attempt]);

  return (
    <section data-testid="usage-page" aria-label="Usage" className="grid gap-4">
      <h2 className="text-lg font-bold text-ink">Usage</h2>
      {failed && (
        <p role="alert" data-testid="usage-error" className="text-meta text-danger">
          Couldn't load usage. Try again in a moment.{' '}
          <button
            type="button"
            data-testid="usage-retry"
            className="font-semibold underline"
            onClick={() => setAttempt((n) => n + 1)}
          >
            Try again
          </button>
        </p>
      )}
      {!failed && view === null && <p className="text-meta text-ink-muted">Loading usage…</p>}
      {view !== null && <UsageBody view={view} onMonth={setMonth} />}
    </section>
  );
}

function UsageBody({ view, onMonth }: { view: UsageView; onMonth: (month: string) => void }) {
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-meta text-ink-muted">
          {view.scope === 'server' ? 'Whole server' : 'Your recordings'} · {view.monthLabel}
        </p>
        <a
          data-testid="usage-export"
          href={usageApi.csvUrl(view.month)}
          download
          className="text-meta font-semibold text-signal-text underline"
        >
          Export CSV
        </a>
      </div>

      <ol data-testid="usage-months" className="panel flex items-end gap-3 p-4" aria-label="Months">
        {view.months.map((m) => (
          <li key={m.month} className="grid flex-1 justify-items-center gap-1">
            <button
              type="button"
              data-testid={`usage-month-${m.month}`}
              aria-pressed={m.selected}
              title={`${m.label}: ${m.costLabel}`}
              onClick={() => onMonth(m.month)}
              className="grid w-full justify-items-center gap-1"
            >
              <span className="flex h-24 w-full items-end">
                <span
                  data-testid={`usage-bar-${m.month}`}
                  className={`w-full rounded-t ${m.selected ? 'bg-signal' : 'bg-edge'}`}
                  style={{ height: `${m.barPct}%` }}
                />
              </span>
              <span className="text-meta font-semibold text-ink">{m.label}</span>
              <span className="text-meta text-ink-muted">{m.costLabel}</span>
            </button>
          </li>
        ))}
      </ol>

      <div className="grid grid-cols-2 gap-3">
        {view.cards.map((card) => (
          <div key={card.title} className="panel grid gap-1 p-4" data-testid="usage-card">
            <span className="text-meta text-ink-muted">{card.title}</span>
            <span className="text-lg font-bold text-ink">{card.value}</span>
            <span className="text-meta text-ink-muted">{card.note}</span>
          </div>
        ))}
      </div>

      <div className="panel relative overflow-x-auto" data-testid="usage-by-task">
        <h3 className="px-4 pt-3 font-bold text-ink">By task</h3>
        <table className="w-full border-collapse text-meta">
          <thead>
            <tr>
              <th
                scope="col"
                className="px-4 py-2 text-left text-xs font-bold uppercase text-ink-muted"
              >
                Task
              </th>
              <th
                scope="col"
                className="px-4 py-2 text-right text-xs font-bold uppercase text-ink-muted"
              >
                Tokens
              </th>
              <th
                scope="col"
                className="px-4 py-2 text-right text-xs font-bold uppercase text-ink-muted"
              >
                Calls
              </th>
              <th
                scope="col"
                className="px-4 py-2 text-right text-xs font-bold uppercase text-ink-muted"
              >
                Audio
              </th>
              <th
                scope="col"
                className="px-4 py-2 text-right text-xs font-bold uppercase text-ink-muted"
              >
                Cost
              </th>
            </tr>
          </thead>
          <tbody>
            {view.byTask.map((row) => (
              <tr key={`${row.label}/${row.detail}`} className="border-t border-edge">
                <th scope="row" className="px-4 py-2 text-left font-normal text-ink">
                  {row.label}
                  <span className="block text-ink-muted">
                    {row.detail} · {row.where === 'local' ? 'Local' : 'Cloud'}
                  </span>
                </th>
                <td className="px-4 py-2 text-right font-mono text-ink-muted">{row.tokensLabel}</td>
                <td className="px-4 py-2 text-right font-mono text-ink-muted">
                  {row.callsLabel ?? '—'}
                </td>
                <td className="px-4 py-2 text-right font-mono text-ink-muted">
                  {row.audioLabel ?? '—'}
                </td>
                <td className="px-4 py-2 text-right font-mono font-semibold text-ink">
                  {row.costLabel}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {view.scope === 'server' && (
        <div className="panel relative overflow-x-auto" data-testid="usage-by-person">
          <h3 className="px-4 pt-3 font-bold text-ink">By person</h3>
          <table className="w-full border-collapse text-meta">
            <thead>
              <tr>
                <th
                  scope="col"
                  className="px-4 py-2 text-left text-xs font-bold uppercase text-ink-muted"
                >
                  Person
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-right text-xs font-bold uppercase text-ink-muted"
                >
                  Tokens
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-right text-xs font-bold uppercase text-ink-muted"
                >
                  Calls
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-right text-xs font-bold uppercase text-ink-muted"
                >
                  Audio
                </th>
                <th
                  scope="col"
                  className="px-4 py-2 text-right text-xs font-bold uppercase text-ink-muted"
                >
                  Cost
                </th>
              </tr>
            </thead>
            <tbody>
              {view.byPerson.map((row) => (
                <tr key={row.name} className="border-t border-edge">
                  <th scope="row" className="px-4 py-2 text-left font-normal text-ink">
                    {row.name}
                    <span className="block text-ink-muted">{row.recordings} recordings</span>
                  </th>
                  <td className="px-4 py-2 text-right font-mono text-ink-muted">
                    {row.tokensLabel}
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-ink-muted">
                    {row.callsLabel ?? '—'}
                  </td>
                  <td className="px-4 py-2 text-right font-mono text-ink-muted">
                    {row.audioLabel ?? '—'}
                  </td>
                  <td className="px-4 py-2 text-right font-mono font-semibold text-ink">
                    {row.costLabel}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-meta text-ink-muted">{view.footnote}</p>
    </>
  );
}
