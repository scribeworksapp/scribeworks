import { createLiveConnection, type LiveConnection } from '@scribeworks/core';
import { useEffect, useState, type ReactNode } from 'react';
import { useMe, useRefreshMe } from '../SignInGate';
import { LiveProvider } from './LiveProvider';

// Same origin: the browser sends the session cookie, and the Vite dev server proxies /hubs.
const connectSameOrigin = () => createLiveConnection({ baseUrl: '' });

// The app's live connection, open while the person is signed in (approved or pending). Each effect run makes its own
// connection, so StrictMode's second mount never reuses a stopped one. A refusal re-reads me: a session that ended
// reads as signed out, and RequireSignIn takes it from there. `connect` must be stable across renders.
export function LiveHost({
  connect = connectSameOrigin,
  children,
}: {
  connect?: () => LiveConnection;
  children: ReactNode;
}) {
  const signedIn = useMe()?.signedIn === true;
  const refreshMe = useRefreshMe();
  const [connection, setConnection] = useState<LiveConnection | null>(null);

  useEffect(() => {
    if (!signedIn) return;
    const opened = connect();
    const offRefused = opened.onRefused(() => refreshMe());
    opened.start();
    // The connection is made here, not in render, so each effect run (StrictMode mounts twice) gets a fresh one.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- publishing the external connection it just opened.
    setConnection(opened);
    return () => {
      offRefused();
      void opened.stop();
      setConnection(null);
    };
  }, [signedIn, connect, refreshMe]);

  return <LiveProvider connection={connection}>{children}</LiveProvider>;
}
