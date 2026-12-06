import type {
  CardPayload,
  LockedSyncEvents,
  LockedSyncNative,
  WidgetSnapshot,
  WindowKind,
} from '../../../modules/lock-card';

export type LockedSyncCall =
  | { method: 'begin'; card: CardPayload }
  | { method: 'arm'; card: CardPayload | null }
  | { method: 'update'; card: CardPayload }
  | { method: 'end'; card: CardPayload | null; lingerMs: number }
  | { method: 'schedule'; reason: 'wifi' | 'network' | 'charging' | 'later'; delayMs: number }
  | { method: 'writeWidget'; snapshot: WidgetSnapshot }
  | { method: 'cardAllowed' }
  | { method: 'openCardSettings' }
  | { method: 'isHot' }
  | { method: 'continuedSupported' };

export interface FakeLockedSync extends LockedSyncNative {
  // Every call, in order.
  calls: LockedSyncCall[];
  // Emits an event to the listeners, as native does.
  emit<E extends keyof LockedSyncEvents>(event: E, payload: LockedSyncEvents[E]): void;
  // What begin() resolves; true by default. A true begin opens a window of `windowKind` and emits `window` open.
  setBeginResult(result: boolean): void;
  setWindowKind(kind: WindowKind): void;
  setCardAllowed(allowed: boolean): void;
  setHot(hot: boolean): void;
  setContinuedSupported(supported: boolean): void;
  readonly windowOpen: boolean;
}

// In memory and inert until a spec drives it: nothing is emitted by itself except what begin and end do, like native.
export function createFakeLockedSync(): FakeLockedSync {
  const calls: LockedSyncCall[] = [];
  const listeners: { [E in keyof LockedSyncEvents]: Set<(p: LockedSyncEvents[E]) => void> } = {
    window: new Set(),
    action: new Set(),
    thermal: new Set(),
  };
  let beginResult = true;
  let kind: WindowKind = 'service';
  let open = false;
  let allowed = true;
  let hot = false;
  let continued = true;

  const emit = <E extends keyof LockedSyncEvents>(event: E, payload: LockedSyncEvents[E]) => {
    for (const listener of [...listeners[event]]) listener(payload);
  };

  return {
    calls,
    emit,
    setBeginResult: (result) => void (beginResult = result),
    setWindowKind: (next) => void (kind = next),
    setCardAllowed: (next) => void (allowed = next),
    setHot: (next) => void (hot = next),
    setContinuedSupported: (next) => void (continued = next),
    get windowOpen() {
      return open;
    },
    begin: async (card) => {
      calls.push({ method: 'begin', card });
      if (!beginResult) return false;
      open = true;
      emit('window', { state: 'open', kind });
      return true;
    },
    arm: (card) => void calls.push({ method: 'arm', card }),
    update: (card) => void calls.push({ method: 'update', card }),
    end: (card, lingerMs) => {
      calls.push({ method: 'end', card, lingerMs });
      if (!open) return;
      open = false;
      emit('window', { state: 'closed', kind, reason: 'done' });
    },
    schedule: (reason, delayMs) => void calls.push({ method: 'schedule', reason, delayMs }),
    writeWidget: (snapshot) => void calls.push({ method: 'writeWidget', snapshot }),
    cardAllowed: async () => {
      calls.push({ method: 'cardAllowed' });
      return allowed;
    },
    openCardSettings: () => void calls.push({ method: 'openCardSettings' }),
    isHot: () => {
      calls.push({ method: 'isHot' });
      return hot;
    },
    continuedSupported: () => {
      calls.push({ method: 'continuedSupported' });
      return continued;
    },
    addListener(event, listener) {
      const set = listeners[event] as Set<typeof listener>;
      set.add(listener);
      return { remove: () => void set.delete(listener) };
    },
  };
}
