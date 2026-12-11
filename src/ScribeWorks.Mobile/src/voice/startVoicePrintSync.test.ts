import { describe, expect, it } from 'vitest';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import type { Session } from '../core/session/SessionStore';
import type { AppStateNow } from '../live/startLive';
import { startVoicePrintSync } from './startVoicePrintSync';

const signedIn: Session = {
  serverUrl: 'https://scribe.example',
  secret: 'swd_x',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'Sam',
    email: 'sam@example.com',
    photoUrl: null,
    state: 'approved',
    isAdmin: false,
  },
};

function fakeAppState() {
  let listener: (state: string) => void = () => undefined;
  const appState: AppStateNow & { change(state: string): void } = {
    addEventListener: (_type, l) => {
      listener = l;
      return { remove: () => (listener = () => undefined) };
    },
    change: (state) => listener(state),
  };
  return appState;
}

function run(session: Session | null = signedIn) {
  const app = fakeAppState();
  let syncs = 0;
  const started = startVoicePrintSync(createFakeSessionStore(session), app, async () => {
    syncs++;
  });
  return { app, started, syncs: () => syncs };
}

describe('startVoicePrintSync', () => {
  it('syncs at start when signed in', () => {
    expect(run().syncs()).toBe(1);
  });

  it('syncs on each move to active', () => {
    const { app, syncs } = run();
    app.change('background');
    expect(syncs()).toBe(1);
    app.change('active');
    app.change('inactive');
    app.change('active');
    expect(syncs()).toBe(3);
  });

  it('syncs on accountChanged', () => {
    const { started, syncs } = run();
    started.accountChanged();
    expect(syncs()).toBe(2);
  });

  it('does nothing while signed out', () => {
    const { app, started, syncs } = run(null);
    app.change('active');
    started.accountChanged();
    expect(syncs()).toBe(0);
  });

  it('stop removes the listener', () => {
    const { app, started, syncs } = run();
    started.stop();
    app.change('active');
    expect(syncs()).toBe(1);
  });
});
