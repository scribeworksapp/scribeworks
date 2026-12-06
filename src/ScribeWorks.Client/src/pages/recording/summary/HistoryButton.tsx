import type { SummaryCard } from '../../../api/summaryTypes';
import { summaryTestIds } from './testIds';
import type { SummaryMode } from './types';

export function HistoryButton({
  card,
  onMode,
}: {
  card: SummaryCard;
  onMode: (mode: SummaryMode) => void;
}) {
  if (card.state !== 'ready') return <span data-testid={summaryTestIds.historyButton} />;
  return (
    <button
      type="button"
      className="btn-ghost"
      data-testid={summaryTestIds.historyButton}
      onClick={() => onMode('history')}
    >
      History
    </button>
  );
}
