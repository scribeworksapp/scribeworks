import { useState } from 'react';
import type { SummaryCard as SummaryCardView } from '../../../api/summaryTypes';
import { SummaryCard } from './SummaryCard';

// Holds the card the way the recording page does, for component tests.
export function SummaryCardStory({
  initial,
  recordingId,
  onSeek,
}: {
  initial: SummaryCardView;
  recordingId: string;
  onSeek: (ms: number) => void;
}) {
  const [card, setCard] = useState(initial);
  return <SummaryCard recordingId={recordingId} card={card} onCard={setCard} onSeek={onSeek} />;
}
