import { summaryTestIds } from './testIds';
import type { CardProps, SummaryMode } from './types';

// TODO replace this placeholder with the version history
export function HistoryPanel(props: CardProps & { onMode: (mode: SummaryMode) => void }) {
  void props;
  return <div data-testid={summaryTestIds.historyPanel} />;
}
