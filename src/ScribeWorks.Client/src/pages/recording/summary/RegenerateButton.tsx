import { summaryTestIds } from './testIds';
import type { CardProps } from './types';

// TODO replace this placeholder with the Regenerate button
export function RegenerateButton(props: CardProps) {
  void props;
  return <span data-testid={summaryTestIds.regenerateButton} />;
}
