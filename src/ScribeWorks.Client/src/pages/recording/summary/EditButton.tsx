import type { SummaryCard } from '../../../api/summaryTypes';
import { summaryTestIds } from './testIds';
import type { SummaryMode } from './types';

// TODO replace this placeholder with the Edit button
export function EditButton(props: { card: SummaryCard; onMode: (mode: SummaryMode) => void }) {
  void props;
  return <span data-testid={summaryTestIds.editButton} />;
}
