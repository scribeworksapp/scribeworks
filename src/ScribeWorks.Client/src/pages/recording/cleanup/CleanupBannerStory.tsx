import { useEffect, useState } from 'react';
import type { CleanupView } from '../../../api/cleanupTypes';
import { ToastProvider } from '../../../components/Toast';
import { stubContract, type StubRoute } from '../../../test-support/stubContract';
import { CleanupBanner } from './CleanupBanner';

const RECORDING = '0193c7a1-5d3e-7b21-9c44-6a1e0f2b8d10';
const golden = import.meta.glob('../../../../../contracts/cleanup/*.json', { import: 'default' });

declare global {
  interface Window {
    // `METHOD path body` of each request the banner sent, in order.
    calls?: string[];
    shownChanges?: number;
  }
}

// Mounts the banner for its component test with the golden file `file` (under src/contracts/cleanup) as the view.
// POST cleanup is answered by `post` (a golden file, or a status), and every request is logged on window.calls.
export function CleanupBannerStory({
  file,
  isAdmin = false,
  viewer = false,
  post = 'cleanup/cleanup-running.json',
}: {
  file: string;
  isAdmin?: boolean;
  viewer?: boolean;
  post?: StubRoute;
}) {
  const [cleanup, setCleanup] = useState<CleanupView | null>(null);
  useState(() => {
    window.calls = [];
    window.shownChanges = 0;
    const restore = stubContract({
      [`POST /api/recordings/${RECORDING}/cleanup`]: post,
    });
    const inner = globalThis.fetch;
    globalThis.fetch = (input, init) => {
      window.calls?.push(`${init?.method ?? 'GET'} ${String(input)} ${String(init?.body ?? '')}`);
      return inner(input, init);
    };
    return restore;
  });
  useEffect(() => {
    const loader = golden[`../../../../../contracts/cleanup/${file}`];
    void loader().then((view) => setCleanup(view as CleanupView));
  }, [file]);
  if (!cleanup) return null;
  return (
    <ToastProvider>
      <CleanupBanner
        cleanup={cleanup}
        recordingId={RECORDING}
        isAdmin={isAdmin}
        viewer={viewer}
        modeMenu={<button type="button">Clean up · Light ▾</button>}
        onShowChanges={() => {
          window.shownChanges = (window.shownChanges ?? 0) + 1;
        }}
      />
    </ToastProvider>
  );
}
