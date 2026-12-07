import { useCallback, useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { cleanupApi } from '../../../api/cleanup';
import type { ChangesView as ChangesData } from '../../../api/cleanupTypes';
import { ChangeToken } from './ChangeToken';
import { ChangesLegend } from './ChangesLegend';
import { cleanupTestIds } from './testIds';

export type ChangesViewProps = {
  recordingId: string;
  // The whole recording's counts line, from the clean-up card.
  changesLabel: string | null;
  onSeek: (startMs: number) => void;
};

type State =
  | { kind: 'loading' }
  | { kind: 'ready'; data: ChangesData }
  | { kind: 'none' }
  | { kind: 'error'; message: string };

// The clean text over the raw text: removed, added and vocabulary words, each with its own mark.
export function ChangesView({ recordingId, changesLabel, onSeek }: ChangesViewProps) {
  const [state, setState] = useState<State>({ kind: 'loading' });

  const load = useCallback(async () => {
    setState({ kind: 'loading' });
    try {
      setState({ kind: 'ready', data: await cleanupApi.changes(recordingId) });
    } catch (error) {
      if (error instanceof ApiError && error.status === 404) setState({ kind: 'none' });
      else
        setState({
          kind: 'error',
          message: error instanceof ApiError ? error.message : 'Something went wrong.',
        });
    }
  }, [recordingId]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- fetch on first open
    void load();
  }, [load]);

  return (
    <div data-testid={cleanupTestIds.changesView} className="grid gap-3 px-5 py-2">
      {state.kind === 'loading' && <p role="status">Loading changes…</p>}
      {state.kind === 'none' && <p>There are no changes to show yet.</p>}
      {state.kind === 'error' && (
        <div role="alert" className="flex items-center gap-3">
          <p>{state.message}</p>
          <button type="button" className="btn-ghost" onClick={() => void load()}>
            Retry
          </button>
        </div>
      )}
      {state.kind === 'ready' && (
        <>
          <ChangesLegend items={state.data.legend} />
          <p className="text-meta text-ink-muted">
            {changesLabel !== null && `${changesLabel} · `}Punctuation and casing changes
            aren&apos;t marked.
          </p>
          <ol className="grid gap-3">
            {state.data.segments.map((segment) => (
              <li key={segment.index} className="grid grid-cols-[4rem_1fr] gap-3">
                <button
                  type="button"
                  onClick={() => onSeek(segment.startMs)}
                  className="font-mono text-meta text-ink-muted hover:text-ink"
                >
                  {segment.timeLabel}
                </button>
                <p>
                  {segment.tokens.map((token, i) => (
                    <span key={i}>
                      {i > 0 && ' '}
                      <ChangeToken token={token} />
                    </span>
                  ))}
                </p>
              </li>
            ))}
          </ol>
        </>
      )}
    </div>
  );
}
