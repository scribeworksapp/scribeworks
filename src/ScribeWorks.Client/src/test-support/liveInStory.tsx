import { createFakeLiveConnection, type FakeLiveConnection } from '@scribeworks/core/testing';
import { useEffect, useState, type ReactNode } from 'react';
import { LiveProvider } from '../realtime/LiveProvider';

declare global {
  interface Window {
    // The story's fake live connection, for pushLive, goLive and dropLive (test-support/live.ts).
    __live?: FakeLiveConnection;
  }
}

// Wraps a story in a LiveProvider whose connection is a fake, already live, that a component test drives through
// window.__live.
export function LiveStoryHost({ children }: { children: ReactNode }) {
  const [connection] = useState(() => {
    const fake = createFakeLiveConnection();
    fake.start();
    fake.goLive();
    return fake;
  });
  useEffect(() => {
    window.__live = connection;
    return () => {
      if (window.__live === connection) delete window.__live;
    };
  }, [connection]);
  return <LiveProvider connection={connection}>{children}</LiveProvider>;
}
