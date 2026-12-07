import { useState } from 'react';
import { ChevronIcon } from '../../../components/icons';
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
  recordingId,
  readOnly = false,
}: CardProps & { onSeek: (ms: number) => void; recordingId: string; readOnly?: boolean }) {
  const [mode, setMode] = useState<SummaryMode>('view');
  const [folded, setFolded] = useState(false);
  const [pickerOpen, setPickerOpen] = useState(false);
  // S13 and S14 stand in for the card: no header, no fold.
  const standIn = card.state === 'notSetUp';
  return (
    <section aria-label="Summary" data-testid={summaryTestIds.card} className="panel">
      {standIn ? (
        <SummaryStateView
          card={card}
          onCard={onCard}
          recordingId={recordingId}
          readOnly={readOnly}
        />
      ) : (
        <>
          <div className="flex items-center gap-2 border-b border-edge p-3">
            <button
              type="button"
              aria-expanded={!folded}
              aria-label={folded ? 'Show summary' : 'Hide summary'}
              className="text-ink-muted hover:text-ink"
              onClick={() => setFolded(!folded)}
            >
              <ChevronIcon className={folded ? '' : 'rotate-90'} />
            </button>
            <div className="min-w-0 flex-1">
              <SummaryHeader
                card={card}
                onCard={onCard}
                recordingId={recordingId}
                onMode={setMode}
                pickerOpen={pickerOpen}
                onPickerOpen={setPickerOpen}
                readOnly={readOnly}
              />
            </div>
          </div>
          {!folded && mode === 'view' && (
            <>
              <SummaryStateView
                card={card}
                onCard={onCard}
                recordingId={recordingId}
                onPickTemplate={() => setPickerOpen(true)}
                readOnly={readOnly}
              />
              <SummaryBody card={card} onSeek={onSeek} />
            </>
          )}
          {!folded && mode === 'edit' && (
            <SummaryEditor card={card} onCard={onCard} recordingId={recordingId} onMode={setMode} />
          )}
          {!folded && mode === 'history' && (
            <HistoryPanel card={card} onCard={onCard} recordingId={recordingId} onMode={setMode} />
          )}
        </>
      )}
    </section>
  );
}
