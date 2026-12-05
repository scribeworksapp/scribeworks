import { summaryTestIds } from './testIds';
import type { CardProps } from './types';

// TODO replace this placeholder with the none, running, failed and not-set-up views
export function SummaryStateView(props: CardProps) {
  void props;
  return <div data-testid={summaryTestIds.stateView} />;
}
