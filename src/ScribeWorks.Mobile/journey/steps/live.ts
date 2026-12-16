import type { LiveConnection, LiveEvent, LiveState } from '@scribeworks/core';
import recordingChanged from '../../../contracts/live/recordingChanged.json';
import { expectShape } from '../shape';
import { MissingInput } from '../skipped';
import type { JourneyContext, Step } from '../Step';
import { need } from './support';

const WAIT_MS = 15_000;

interface Open {
  connection: LiveConnection;
  events: LiveEvent[];
  wake: (() => void)[];
}

// One connection per journey run, found through the run's own `ids` map.
const open = new WeakMap<JourneyContext['ids'], Open>();

// Resolves when `done` says so (checked now and on each wake); a throw from `done` rejects. Gives up after WAIT_MS.
function waitFor(state: Open, done: () => boolean, what: string): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    const finish = (settle: () => void) => {
      clearTimeout(timer);
      state.wake.splice(state.wake.indexOf(check), 1);
      settle();
    };
    const check = () => {
      try {
        if (done()) finish(resolve);
      } catch (error) {
        finish(() => reject(error));
      }
    };
    const timer = setTimeout(
      () => finish(() => reject(new Error(`Waited ${WAIT_MS / 1000} s for ${what}`))),
      WAIT_MS,
    );
    state.wake.push(check);
    check();
  });
}

// Opens the live connection before the upload, so the event the upload causes can't be missed.
export const liveConnectsStep: Step = {
  name: 'live connects',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    const connection = context.connectLive();
    const state: Open = { connection, events: [], wake: [] };
    const notify = () => [...state.wake].forEach((wake) => wake());
    connection.onEvent((event) => {
      state.events.push(event);
      notify();
    });
    let latest: LiveState = connection.state();
    connection.onState((s) => {
      latest = s;
      notify();
    });
    context.atEnd(() => connection.stop());
    connection.start();
    await waitFor(
      state,
      () => {
        if (latest === 'offline') throw new Error('The live connection went offline');
        return latest === 'live';
      },
      'the connection to be live',
    );
    open.set(context.ids, state);
  },
};

// After the upload: the server told this phone the recording changed.
export const liveHeardStep: Step = {
  name: 'live heard the upload',
  async run(context) {
    const state = open.get(context.ids);
    if (!state) throw new MissingInput('a live connection');
    const id = need(context, 'plain', 'the uploaded recording');
    const heard = () =>
      state.events.find((e) => e.type === 'recordingChanged' && e.recordingId === id);
    await waitFor(state, () => heard() !== undefined, `recordingChanged for ${id}`);
    expectShape(heard(), recordingChanged);
  },
};
