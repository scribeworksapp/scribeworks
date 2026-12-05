import type { SummaryCard } from '../../../api/summaryTypes';
import { summaryTestIds } from './testIds';

// TODO replace this placeholder with the side-panel block
export function SummaryDetails(props: { card: SummaryCard }) {
  void props;
  return <div data-testid={summaryTestIds.details} />;
}
