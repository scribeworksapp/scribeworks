import type { LiveEvent, LiveState } from '@scribeworks/core';
import { useContext, useEffect, useRef, useSyncExternalStore } from 'react';
import { LiveContext } from './liveContext';

// Calls the latest listener for each live event, without re-subscribing on each render.
export function useLiveEvent(listener: (e: LiveEvent) => void): void {
  const connection = useContext(LiveContext);
  const latest = useRef(listener);
  useEffect(() => {
    latest.current = listener;
  });
  useEffect(() => connection?.onEvent((e) => latest.current(e)), [connection]);
}

// Calls reRead each time the connection goes live after mount (it may have missed events while it was down). Not on
// mount when it is already live: the screen's own first fetch covers that.
export function useReReadOnLive(reRead: () => void): void {
  const connection = useContext(LiveContext);
  const latest = useRef(reRead);
  useEffect(() => {
    latest.current = reRead;
  });
  useEffect(() => {
    if (!connection) return;
    let previous = connection.state();
    return connection.onState((state) => {
      if (state === 'live' && previous !== 'live') latest.current();
      previous = state;
    });
  }, [connection]);
}

const noConnection = () => () => {};

// The connection's state; 'offline' when there is none.
export function useLiveState(): LiveState {
  const connection = useContext(LiveContext);
  return useSyncExternalStore(
    connection ? connection.onState : noConnection,
    () => connection?.state() ?? 'offline',
  );
}
