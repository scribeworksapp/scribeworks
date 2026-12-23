import { describe, expect, it } from 'vitest';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import type { NewRecording } from '../core/recordings/RecordingsRepo';
import { createFakeSessionStore } from '../core/session/fakeSessionStore';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { createFakeServerTranscriptionSettings } from '../core/transcription/fakeServerTranscriptionSettings';
import {
  createFakeTranscriptionApi,
  fakeOptions,
  fakeOptionsOff,
} from '../core/transcription/fakeTranscriptionApi';
import type { TranscriptionOptions } from '../core/transcription/TranscriptionApi';
import type { ServerTranscriptionSettingsValue } from '../core/transcription/ServerTranscriptionSettings';
import {
  createTranscriptionOptionsStore,
  type TranscriptionOptionsStore,
} from '../core/transcription/TranscriptionOptionsStore';
import {
  onServerChoice,
  serverWillTranscribe,
  withTranscribeOnStamp,
} from './withTranscribeOnStamp';

const input = (externalId = 'r1'): NewRecording => ({
  sourceKind: 'plaud',
  sourceName: 'Recorder',
  externalId,
  title: 'T',
  recordedAt: '2026-12-05T07:15:00+07:00',
  durationMs: 1000,
  audioUri: 'file:///a.ogg',
  mimeType: 'audio/ogg',
});

// A store that holds options already, as after a refresh.
function optionsStore(value: TranscriptionOptions | null): TranscriptionOptionsStore {
  return {
    get: () => value,
    ready: async () => undefined,
    subscribe: () => () => undefined,
    refresh: async () => undefined,
  };
}

function stamped(settings: Partial<ServerTranscriptionSettingsValue>, options = fakeOptions) {
  return withTranscribeOnStamp(createMemoryRepo(), {
    settings: createFakeServerTranscriptionSettings(settings),
    options: optionsStore(options),
  });
}

describe('withTranscribeOnStamp', () => {
  it('stamps a new row with the server default when the setting is on and the options are shown', async () => {
    const { recording } = await stamped({ on: true }).add(input());
    expect(recording.transcribeOn).toEqual({
      where: 'server',
      model: 'local/whisper-large-v3-turbo-int8',
      modelLabel: 'Whisper large-v3-turbo · int8',
    });
  });

  it('stamps the model the person picked while the server still offers it', async () => {
    const [local, offered] = fakeOptions.models;
    const cloud = { ...offered, needsConsent: false };
    const options = { ...fakeOptions, models: [local, cloud] };
    const { recording } = await stamped({ on: true, model: cloud.ref }, options).add(input());
    expect(recording.transcribeOn).toEqual({
      where: 'server',
      model: cloud.ref,
      modelLabel: cloud.name,
    });
  });

  it('never asks for a cloud model the person has not agreed to', async () => {
    const cloud = fakeOptions.models[1];
    expect(cloud.needsConsent).toBe(true);
    const { recording } = await stamped({ on: true, model: cloud.ref }).add(input());
    expect(recording.transcribeOn?.model).toBe('local/whisper-large-v3-turbo-int8');
  });

  it('leaves the row to the phone when every model needs an agreement first', async () => {
    const cloud = fakeOptions.models[1];
    const options = { ...fakeOptions, defaultRef: cloud.ref, models: [cloud] };
    const { recording } = await stamped({ on: true, model: cloud.ref }, options).add(input());
    expect(recording.transcribeOn).toBeUndefined();
  });

  it('uses the first usable model when the default is one the person has not agreed to', async () => {
    const options = { ...fakeOptions, defaultRef: fakeOptions.models[1].ref };
    const { recording } = await stamped({ on: true }, options).add(input());
    expect(recording.transcribeOn?.model).toBe('local/whisper-large-v3-turbo-int8');
  });

  it('uses the default when the picked model is no longer offered', async () => {
    const { recording } = await stamped({ on: true, model: 'local/gone' }).add(input());
    expect(recording.transcribeOn?.model).toBe('local/whisper-large-v3-turbo-int8');
  });

  it('does not stamp with the setting off', async () => {
    const { recording } = await stamped({ on: false }).add(input());
    expect(recording.transcribeOn).toBeUndefined();
  });

  it('does not stamp when the options are not shown', async () => {
    const { recording } = await stamped({ on: true }, fakeOptionsOff).add(input());
    expect(recording.transcribeOn).toBeUndefined();
  });

  it('does not stamp when the server never answered this sign-in', async () => {
    const repo = withTranscribeOnStamp(createMemoryRepo(), {
      settings: createFakeServerTranscriptionSettings({ on: true }),
      options: optionsStore(null),
    });
    expect((await repo.add(input())).recording.transcribeOn).toBeUndefined();
  });

  it('does not stamp when nothing is on offer', async () => {
    const { recording } = await stamped(
      { on: true },
      { ...fakeOptions, defaultRef: null, models: [] },
    ).add(input());
    expect(recording.transcribeOn).toBeUndefined();
  });

  it('stamps when the settings and options load late', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let settingsValue: ServerTranscriptionSettingsValue = {
      on: false,
      model: null,
      consented: [],
    };
    let optionsValue: TranscriptionOptions | null = null;
    const settings = {
      ...createFakeServerTranscriptionSettings(),
      ready: gate.then(() => {
        settingsValue = { on: true, model: null, consented: [] };
      }),
      get: () => settingsValue,
    };
    const options: TranscriptionOptionsStore = {
      ...optionsStore(null),
      get: () => optionsValue,
      ready: () =>
        gate.then(() => {
          optionsValue = fakeOptions;
        }),
    };
    const pending = withTranscribeOnStamp(createMemoryRepo(), { settings, options }).add(input());
    release();
    expect((await pending).recording.transcribeOn?.where).toBe('server');
  });

  it('stamps offline after a restart from the options kept from the last run', async () => {
    const api = createFakeTranscriptionApi();
    api.failWith = new ApiFailure('offline');
    const session = createFakeSessionStore({
      serverUrl: 'https://one.example',
      secret: 's',
      deviceId: 'd1',
      me: {
        signedIn: true,
        name: null,
        email: null,
        photoUrl: null,
        state: 'approved',
        isAdmin: false,
      },
    });
    const owner = 'https://one.example|d1';
    const options = createTranscriptionOptionsStore(api, session, {
      load: async () => ({ owner, options: fakeOptions }),
      save: async () => undefined,
    });
    const repo = withTranscribeOnStamp(createMemoryRepo(), {
      settings: createFakeServerTranscriptionSettings({ on: true }),
      options,
    });
    expect((await repo.add(input())).recording.transcribeOn?.where).toBe('server');
  });

  it('adding never fails because a store rejects', async () => {
    const options: TranscriptionOptionsStore = {
      ...optionsStore(fakeOptions),
      ready: () => Promise.reject(new Error('boom')),
    };
    const repo = withTranscribeOnStamp(createMemoryRepo(), {
      settings: createFakeServerTranscriptionSettings({ on: true }),
      options,
    });
    expect((await repo.add(input())).created).toBe(true);
  });

  it('leaves a row that already carries transcribeOn as it is, and adds it once', async () => {
    const repo = stamped({ on: true });
    const own = { where: 'server' as const, model: 'local/x', modelLabel: 'X' };
    const first = await repo.add({ ...input(), transcribeOn: own });
    expect(first.recording.transcribeOn).toEqual(own);
    const again = await repo.add(input());
    expect(again.created).toBe(false);
  });
});

describe('serverWillTranscribe', () => {
  const depsFor = (settings: Partial<ServerTranscriptionSettingsValue>, options = fakeOptions) => ({
    settings: createFakeServerTranscriptionSettings(settings),
    options: optionsStore(options),
  });

  it('ServerWillTranscribe_WhenAddWouldStamp_IsTrue', async () => {
    expect(await serverWillTranscribe(depsFor({ on: true }))).toBe(true);
  });

  it('ServerWillTranscribe_WhenAddWouldNotStamp_IsFalse', async () => {
    expect(await serverWillTranscribe(depsFor({ on: false }))).toBe(false);
    expect(await serverWillTranscribe(depsFor({ on: true }, fakeOptionsOff))).toBe(false);
  });

  it('waits for the stores to load', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => (release = resolve));
    let value = false;
    const settings = {
      ...createFakeServerTranscriptionSettings({ on: false }),
      ready: gate.then(() => void (value = true)),
      get: () => ({ on: value, model: null, consented: [] }),
    };
    const pending = serverWillTranscribe({ settings, options: optionsStore(fakeOptions) });
    release();
    expect(await pending).toBe(true);
  });

  it('survives a store that rejects', async () => {
    const deps = depsFor({ on: true });
    const options = { ...deps.options, ready: () => Promise.reject(new Error('boom')) };
    expect(await serverWillTranscribe({ ...deps, options })).toBe(true);
  });

  it('OnServerChoice_FiresForEitherStore', async () => {
    const settings = createFakeServerTranscriptionSettings({ on: true });
    let optionsListener: () => void = () => undefined;
    const options: TranscriptionOptionsStore = {
      ...optionsStore(fakeOptions),
      subscribe: (listener) => {
        optionsListener = listener;
        return () => (optionsListener = () => undefined);
      },
    };
    let fired = 0;
    const stop = onServerChoice({ settings, options }, () => fired++);
    await settings.set({ on: false });
    expect(fired).toBe(1);
    optionsListener();
    expect(fired).toBe(2);
    stop();
    await settings.set({ on: true });
    optionsListener();
    expect(fired).toBe(2);
  });
});
