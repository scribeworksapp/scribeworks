import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError } from '../../../api/client';
import { summaryApi } from '../../../api/summary';
import type { SummaryCard } from '../../../api/summaryTypes';
import { summaryTestIds } from './testIds';
import type { CardProps } from './types';

const running = ['queued', 'detecting', 'summarising', 'combining'];

function Parts({ card }: { card: SummaryCard }) {
  const total = card.partsTotal;
  if (total === null || total < 2) return null;
  const done = card.partsDone ?? 0;
  return (
    <ol className="flex flex-wrap gap-3 text-meta text-ink-dim" aria-label="Parts">
      {Array.from({ length: total }, (_, index) => (
        <li key={index}>
          Part {index + 1}
          {index < done ? ' ✓' : ''}
        </li>
      ))}
    </ol>
  );
}

// Everything the card shows besides a finished summary: none, running, failed, not set up,
// too short, the regenerating banner and Detect's "not sure" choices (S9-S17, S21, S22).
export function SummaryStateView({
  card,
  onCard,
  recordingId,
  onPickTemplate,
  readOnly = false,
}: CardProps & { recordingId: string; onPickTemplate?: () => void; readOnly?: boolean }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function summarise(templateId?: string) {
    setBusy(true);
    setProblem(null);
    try {
      onCard(await summaryApi.summarise(recordingId, templateId ? { templateId } : {}));
    } catch (error) {
      setProblem(error instanceof ApiError ? error.message : 'Something went wrong.');
    } finally {
      setBusy(false);
    }
  }

  // A viewer sees the state but cannot act on it.
  const action = (label: string, templateId?: string) =>
    readOnly ? null : (
      <button
        key={templateId ?? label}
        type="button"
        className="btn-ghost"
        disabled={busy}
        onClick={() => void summarise(templateId)}
      >
        {label}
      </button>
    );

  const state = card.state;
  return (
    <div data-testid={summaryTestIds.stateView} className="grid gap-2 px-4 pt-3 empty:hidden">
      {card.regenerating !== null && (
        <p role="status" className="rounded-panel bg-info-soft p-2 text-meta text-info">
          {card.regenerating}
        </p>
      )}

      {state === 'none' && (
        <>
          <p>{card.stateLabel}</p>
          <div>{action('Summarise')}</div>
        </>
      )}

      {state === 'tooShort' && (
        <>
          <p>
            <strong>{card.stateLabel}</strong> {card.stateDetail}
          </p>
          <div>{action('Summarise anyway')}</div>
        </>
      )}

      {running.includes(state) && (
        <>
          <p role="status">
            <strong>{card.stateLabel}</strong>
            {card.stateDetail !== null && (
              <span className="text-ink-muted"> {card.stateDetail}</span>
            )}
          </p>
          <Parts card={card} />
        </>
      )}

      {state === 'failed' && (
        <>
          <p role="alert">
            <strong>{card.stateLabel}</strong> {card.error}
          </p>
          <div className="flex items-center gap-3">
            {action('Try again')}
            {card.canSetUp && !readOnly && (
              <Link to="/settings/summaries" className="text-meta text-signal-text underline">
                Check Settings › Summaries
              </Link>
            )}
          </div>
        </>
      )}

      {state === 'notSetUp' && (
        <>
          <p>{card.stateDetail}</p>
          {card.canSetUp && !readOnly && (
            <div>
              <Link to="/settings/summaries" className="btn-signal">
                Set up summaries
              </Link>
            </div>
          )}
        </>
      )}

      {card.notSure !== null && !readOnly && (
        <div className="grid gap-2">
          <p>
            <strong>Not sure · used General</strong> {card.notSure.message}
          </p>
          <div className="flex flex-wrap gap-2">
            {card.notSure.choices.map((choice) => action(choice.label, choice.templateId))}
            {onPickTemplate && (
              <button type="button" className="btn-ghost" onClick={onPickTemplate}>
                Another template
              </button>
            )}
          </div>
        </div>
      )}

      {problem !== null && (
        <p role="alert" className="text-meta text-danger">
          {problem}
        </p>
      )}
    </div>
  );
}
