import type { SummaryCard } from '../../../api/summaryTypes';

// Polls the card while pollAfterMs is set. The only place the SPA may use timers for polling (C1).
// TODO replace this with the real poll that calls onCard
export function useSummaryPoll(
  recordingId: string,
  card: SummaryCard,
  onCard: (card: SummaryCard) => void,
): SummaryCard {
  void recordingId;
  void onCard;
  return card;
}
