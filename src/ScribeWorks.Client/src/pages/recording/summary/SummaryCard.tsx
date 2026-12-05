import { useState } from 'react';
import { HistoryPanel } from './HistoryPanel';
import { SummaryBody } from './SummaryBody';
import { SummaryEditor } from './SummaryEditor';
import { SummaryHeader } from './SummaryHeader';
import { SummaryStateView } from './SummaryStateView';
import { summaryTestIds } from './testIds';
import type { CardProps, SummaryMode } from './types';

// The card shell. The card itself lives in the recording page; this holds only the mode.
export function SummaryCard({
  card,
  onCard,
  onSeek,
}: CardProps & { onSeek: (ms: number) => void }) {
  const [mode, setMode] = useState<SummaryMode>('view');
  return (
    <section aria-label="Summary" data-testid={summaryTestIds.card} className="panel">
      <SummaryHeader card={card} onCard={onCard} onMode={setMode} />
      {mode === 'view' && (
        <>
          <SummaryStateView card={card} onCard={onCard} />
          <SummaryBody card={card} onSeek={onSeek} />
        </>
      )}
      {mode === 'edit' && <SummaryEditor card={card} onCard={onCard} onMode={setMode} />}
      {mode === 'history' && <HistoryPanel card={card} onCard={onCard} onMode={setMode} />}
    </section>
  );
}
