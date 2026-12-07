import { useState } from 'react';
import { Route, Routes } from 'react-router-dom';
import type { SummaryCard } from '../../api/summaryTypes';
import { ToastProvider } from '../../components/Toast';
import { stubContract, type StubRoute } from '../../test-support/stubContract';
import { RecordingTitle } from './RecordingTitle';

const RECORDING = '0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10';

declare global {
  interface Window {
    // Each title the page was asked to save, in order.
    saved?: string[];
    // The suggestedTitle of each card handed back to the page, in order.
    cards?: (string | null)[];
    // The overview of each card handed back to the page, in order.
    overviews?: (string | null)[];
  }
}

// Holds the title and card the way the recording page does, for component tests. `rename` fails the save when set;
// `dismiss` answers POST title-suggestion/dismiss (a golden file, or a status).
export function RecordingTitleStory({
  card,
  viewer = false,
  rename = true,
  dismiss = 'summaries/summary-card-ready.json',
  freshenOnRename,
}: {
  card: SummaryCard;
  viewer?: boolean;
  rename?: boolean;
  dismiss?: StubRoute;
  // A fresher card the page reads while the rename is in flight.
  freshenOnRename?: SummaryCard;
}) {
  const [title, setTitle] = useState('Plaud NOTE · 3 Dec 10:00');
  const [summary, setSummary] = useState(card);
  const [slot, setSlot] = useState<HTMLElement | null>(null);
  useState(() => {
    window.saved = [];
    window.cards = [];
    window.overviews = [];
    return stubContract({
      [`POST /api/recordings/${RECORDING}/summary/title-suggestion/dismiss`]: dismiss,
    });
  });
  return (
    <ToastProvider>
      <Routes>
        <Route
          path="/recordings/:id"
          element={
            <RecordingTitle
              title={title}
              summary={summary}
              viewer={viewer}
              onSave={async (next) => {
                window.saved?.push(next);
                if (!rename) throw new Error('Could not rename');
                setTitle(next);
                if (freshenOnRename) setSummary(freshenOnRename);
              }}
              stripSlot={slot}
              onCard={(c) => {
                window.cards?.push(c.suggestedTitle);
                window.overviews?.push(c.overview);
                setSummary(c);
              }}
            />
          }
        />
      </Routes>
      <div ref={setSlot} />
    </ToastProvider>
  );
}
