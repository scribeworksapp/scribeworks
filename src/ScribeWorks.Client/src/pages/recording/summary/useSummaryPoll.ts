import { useEffect, useRef } from 'react';
import { summaryApi } from '../../../api/summary';
import type { SummaryCard } from '../../../api/summaryTypes';

// Polls the card while pollAfterMs is set, at that interval, and stops when it is null or on unmount.
// The only place the SPA may use timers for polling (C1).
export function useSummaryPoll(
  recordingId: string,
  card: SummaryCard,
  onCard: (card: SummaryCard) => void,
): SummaryCard {
  const latest = useRef(onCard);
  useEffect(() => {
    latest.current = onCard;
  });

  useEffect(() => {
    if (card.pollAfterMs === null) return;
    let live = true;
    const timer = setTimeout(() => {
      summaryApi
        .get(recordingId)
        .then((next) => {
          if (live) latest.current(next);
        })
        .catch(() => undefined);
    }, card.pollAfterMs);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [recordingId, card]);

  return card;
}
