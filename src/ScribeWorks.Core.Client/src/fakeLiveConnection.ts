import { isLiveEvent, type LiveEvent } from './liveEvent';
import type { LiveConnection, LiveState } from './liveConnection';
import { listeners } from './listeners';

// A LiveConnection a test drives by hand: Vitest tests, and the web's component-test stories (LiveStoryHost).
export interface FakeLiveConnection extends LiveConnection {
  deliver(e: LiveEvent): void;
  goLive(): void;
  // The connection is lost: 'reconnecting'.
  drop(): void;
  refuse(status: 401 | 403): void;
  readonly starts: number;
  readonly stops: number;
}

export function createFakeLiveConnection(): FakeLiveConnection {
  const states = listeners<LiveState>();
  const events = listeners<LiveEvent>();
  const refusals = listeners<401 | 403>();
  let current: LiveState = 'connecting';
  let starts = 0;
  let stops = 0;
  // As with the real connection, after stop() or a refusal nothing moves the state again.
  let finished = false;

  const go = (next: LiveState) => {
    if (finished || current === next) return;
    current = next;
    states.emit(next);
  };

  return {
    start() {
      starts += 1;
    },
    async stop() {
      stops += 1;
      go('offline');
      finished = true;
    },
    state: () => current,
    onState: states.add,
    onEvent: events.add,
    onRefused: refusals.add,
    // As the real connection does, a frame of unknown type, or any frame once finished, is dropped (a story may push
    // anything).
    deliver(e) {
      if (!finished && isLiveEvent(e)) events.emit(e);
    },
    goLive: () => go('live'),
    drop: () => go('reconnecting'),
    refuse(status) {
      if (finished) return;
      go('offline');
      finished = true;
      refusals.emit(status);
    },
    get starts() {
      return starts;
    },
    get stops() {
      return stops;
    },
  };
}
