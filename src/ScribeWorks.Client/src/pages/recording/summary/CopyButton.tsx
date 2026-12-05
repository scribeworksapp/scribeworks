import { summaryTestIds } from './testIds';
import type { CardProps } from './types';

// TODO replace this placeholder with the Copy button
export function CopyButton(props: CardProps) {
  void props;
  return <span data-testid={summaryTestIds.copyButton} />;
}
