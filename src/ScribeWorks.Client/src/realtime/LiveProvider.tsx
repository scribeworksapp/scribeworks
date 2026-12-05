import type { LiveConnection } from '@scribeworks/core';
import { useEffect, type ReactNode } from 'react';
import { useRefreshMe } from '../SignInGate';
import { LiveContext } from './liveContext';

// Puts a live connection in context for the hooks. null (LiveHost while signed out) means none. Every host refreshes
// me on accountChanged, so an approval or rejection reaches the Pending page and RequireSignIn.
export function LiveProvider({
  connection,
  children,
}: {
  connection: LiveConnection | null;
  children: ReactNode;
}) {
  const refreshMe = useRefreshMe();
  useEffect(
    () =>
      connection?.onEvent((e) => {
        if (e.type === 'accountChanged') refreshMe();
      }),
    [connection, refreshMe],
  );
  return <LiveContext.Provider value={connection}>{children}</LiveContext.Provider>;
}
