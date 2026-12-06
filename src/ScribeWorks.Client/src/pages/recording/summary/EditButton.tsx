import type { SummaryCard } from '../../../api/summaryTypes';
import { summaryTestIds } from './testIds';
import type { SummaryMode } from './types';

export function EditButton({
  card,
  onMode,
}: {
  card: SummaryCard;
  onMode: (mode: SummaryMode) => void;
}) {
  if (card.markdown === null) return <span data-testid={summaryTestIds.editButton} />;
  return (
    <button
      type="button"
      className="btn-ghost"
      data-testid={summaryTestIds.editButton}
      onClick={() => onMode('edit')}
    >
      Edit
    </button>
  );
}
