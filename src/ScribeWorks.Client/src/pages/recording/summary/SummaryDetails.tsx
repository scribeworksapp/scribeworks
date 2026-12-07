import type { ReactNode } from 'react';
import type { SummaryCard } from '../../../api/summaryTypes';
import { summaryHistoryHash } from './SummaryCard';
import { summaryTestIds } from './testIds';

// The side panel's Summary block (W6). Detect's lines are plain labels from the server.
export function SummaryDetails({
  card,
  readOnly = false,
}: {
  card: SummaryCard;
  readOnly?: boolean;
}) {
  const details = card.details;
  let rows: [string, ReactNode][] = [];
  if (details !== null) {
    rows = [['Template', details.template]];
    if (details.detected !== null) rows.push(['Detected', details.detected]);
    if (details.runnerUp !== null) rows.push(['Runner-up', details.runnerUp]);
    if (details.sampleRead !== null) rows.push(['Sample read', details.sampleRead]);
    rows.push(
      ['Made', details.made],
      ['Model', details.model],
      ['Sent to', details.sentTo],
      ['Parts', details.parts],
      [
        'Versions',
        <>
          {details.versions}
          {card.state === 'ready' && !readOnly && (
            <>
              {' · '}
              <a href={summaryHistoryHash} className="font-bold text-ink hover:underline">
                History
              </a>
            </>
          )}
        </>,
      ],
    );
  } else if (card.state !== 'none' && card.state !== 'notSetUp') {
    rows = [
      ['State', card.stateDetail ? `${card.stateLabel} · ${card.stateDetail}` : card.stateLabel],
    ];
  }
  if (rows.length === 0) return <div data-testid={summaryTestIds.details} />;
  return (
    <div data-testid={summaryTestIds.details} className="mt-4 border-t border-edge pt-3">
      <h3 className="text-xs font-bold tracking-widest text-ink-muted uppercase">Summary</h3>
      <dl className="mt-3 grid grid-cols-[96px_1fr] gap-x-3 gap-y-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="text-ink-muted">{label}</dt>
            <dd className="text-ink">{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}
