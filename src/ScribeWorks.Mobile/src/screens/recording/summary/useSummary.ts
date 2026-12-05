import { useCallback, useEffect, useState } from 'react';
import type { SummaryCard } from '../../../core/summary/types';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { useServices } from '../../../services/ServicesProvider';

export type SummaryFailure = 'offline' | 'failed';

export interface SummaryView {
  card: SummaryCard | null;
  loading: boolean;
  failure: SummaryFailure | null;
  retry: () => void;
}

// C1: the summary card for a recording that is on the server. While the card says something is running
// (pollAfterMs is set) and the screen is focused it asks again after that long; when nothing runs it stops.
export function useSummary(serverId: string | undefined, focused: boolean): SummaryView {
  const { api } = useServices();
  const [card, setCard] = useState<SummaryCard | null>(null);
  const [loading, setLoading] = useState(false);
  const [failure, setFailure] = useState<SummaryFailure | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!serverId) {
      setCard(null);
      setFailure(null);
      setLoading(false);
      return;
    }
    if (!focused) return;
    let live = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const load = async () => {
      try {
        const next = await api.getSummary(serverId);
        if (!live) return;
        setCard(next);
        setFailure(null);
        setLoading(false);
        if (next.pollAfterMs !== null) timer = setTimeout(() => void load(), next.pollAfterMs);
      } catch (error) {
        if (!live) return;
        setFailure(error instanceof ApiFailure && error.kind === 'offline' ? 'offline' : 'failed');
        setLoading(false);
      }
    };
    setLoading(true);
    void load();
    return () => {
      live = false;
      if (timer) clearTimeout(timer);
    };
  }, [api, serverId, focused, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);
  return { card, loading, failure, retry };
}
