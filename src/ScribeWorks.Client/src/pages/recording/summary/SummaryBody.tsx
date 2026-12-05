import type { SummaryCard } from '../../../api/summaryTypes';
import { summaryTestIds } from './testIds';

// TODO replace this placeholder with the overview and sections
export function SummaryBody(props: { card: SummaryCard; onSeek: (ms: number) => void }) {
  void props;
  return <div data-testid={summaryTestIds.body} />;
}
