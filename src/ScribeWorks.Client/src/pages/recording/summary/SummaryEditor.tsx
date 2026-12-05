import { summaryTestIds } from './testIds';
import type { CardProps, SummaryMode } from './types';

// TODO replace this placeholder with the Markdown editor
export function SummaryEditor(props: CardProps & { onMode: (mode: SummaryMode) => void }) {
  void props;
  return <div data-testid={summaryTestIds.editor} />;
}
