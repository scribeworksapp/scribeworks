import { CopyButton } from './CopyButton';
import { EditButton } from './EditButton';
import { HistoryButton } from './HistoryButton';
import { RegenerateButton } from './RegenerateButton';
import { summaryTestIds } from './testIds';
import { TemplatePicker } from './TemplatePicker';
import type { CardProps, SummaryMode } from './types';

// TODO replace this placeholder with the card header
export function SummaryHeader({
  card,
  onCard,
  onMode,
}: CardProps & { onMode: (mode: SummaryMode) => void }) {
  return (
    <div data-testid={summaryTestIds.header}>
      <TemplatePicker card={card} onCard={onCard} />
      <EditButton card={card} onMode={onMode} />
      <RegenerateButton card={card} onCard={onCard} />
      <HistoryButton card={card} onMode={onMode} />
      <CopyButton card={card} onCard={onCard} />
    </div>
  );
}
