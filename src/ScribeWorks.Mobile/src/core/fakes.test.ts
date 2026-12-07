import { describe, expect, it } from 'vitest';
import type { AudioDecoder } from './audio/AudioDecoder';
import { createFakeAudioDecoder } from './audio/fakeAudioDecoder';
import type { NearbyDevicesStore } from './devices/NearbyDevicesStore';
import { createFakeNearbyDevicesStore } from './devices/fakeNearbyDevicesStore';
import type { Pipeline, Stage } from './pipeline/Pipeline';
import { createFakePipeline } from './pipeline/fakePipeline';
import { createFakeTranscribeStage, createFakeUploadStage } from './pipeline/fakeStages';
import type { BleLink } from './plaud/BleLink';
import type { PlaudKeys } from './plaud/PlaudKeys';
import { createFakeBleLink, createFakePlaudKeys } from './plaud/fakeBleLink';
import { createFakeRecordingsRepo } from './recordings/fakeRecordingsRepo';
import type { RecordingsRepo } from './recordings/RecordingsRepo';
import { createFakeSessionStore } from './session/fakeSessionStore';
import type { SessionStore } from './session/SessionStore';
import type { DeviceDiscovery, DeviceSource, DeviceSourcesRegistry } from './sources/DeviceSource';
import {
  createFakeDeviceDiscovery,
  createFakeDeviceSource,
  createFakeDeviceSources,
} from './sources/fakeDeviceSources';
import { createFakeSources } from './sources/fakeSources';
import type { SourcesRegistry } from './sources/types';
import { createFakePendingNames } from './speakers/fakePendingNames';
import { createFakeSpeakersApi } from './speakers/fakeSpeakersApi';
import type { PendingNames } from './speakers/PendingNames';
import type { SpeakersApi } from './speakers/SpeakersApi';
import {
  createFakeModelStore,
  createFakePowerPolicy,
  createFakeTranscriber,
} from './transcribe/fakeTranscribe';
import type { ModelStore } from './transcribe/ModelStore';
import type { PowerPolicy } from './transcribe/PowerPolicy';
import type { Transcriber } from './transcribe/Transcriber';
import { createFakeRecordingsApi, createFakeUploadSettings } from './upload/fakeUpload';
import { ApiFailure, type RecordingsApi } from './upload/RecordingsApi';
import type { UploadSettings } from './upload/UploadSettings';

// The `satisfies` lines are what tsc checks; the test then exercises each fake once.
const fakes = {
  repo: createFakeRecordingsRepo() satisfies RecordingsRepo,
  api: createFakeRecordingsApi() satisfies RecordingsApi,
  session: createFakeSessionStore() satisfies SessionStore,
  transcriber: createFakeTranscriber() satisfies Transcriber,
  decoder: createFakeAudioDecoder() satisfies AudioDecoder,
  power: createFakePowerPolicy() satisfies PowerPolicy,
  models: createFakeModelStore() satisfies ModelStore,
  uploadSettings: createFakeUploadSettings() satisfies UploadSettings,
  nearby: createFakeNearbyDevicesStore() satisfies NearbyDevicesStore,
  deviceSources: createFakeDeviceSources() satisfies DeviceSourcesRegistry,
  deviceDiscovery: createFakeDeviceDiscovery() satisfies DeviceDiscovery,
  deviceSource: createFakeDeviceSource({
    sourceKind: 'plaud',
    id: 'd1',
    name: 'Recorder',
  }) satisfies DeviceSource,
  sources: createFakeSources() satisfies SourcesRegistry,
  pipeline: createFakePipeline() satisfies Pipeline,
  transcribeStage: createFakeTranscribeStage() satisfies Stage,
  uploadStage: createFakeUploadStage() satisfies Stage,
  ble: createFakeBleLink() satisfies BleLink,
  keys: createFakePlaudKeys() satisfies PlaudKeys,
  speakers: createFakeSpeakersApi() satisfies SpeakersApi,
  pendingNames: createFakePendingNames() satisfies PendingNames,
};

describe('fakes', () => {
  it('every C6 interface has a fake that type-checks against it', async () => {
    expect(Object.keys(fakes)).toHaveLength(20);
    expect(fakes.sources.list().map((s) => s.kind)).toEqual(['mic', 'file', 'plaud']);
    expect(fakes.nearby.list()).toEqual([]);
    expect(fakes.deviceSources.list()).toEqual([]);
    expect(fakes.deviceSources.add({ sourceKind: 'plaud', id: 'x', name: 'P' })).toBe(
      fakes.deviceSources.add({ sourceKind: 'plaud', id: 'x', name: 'P' }),
    );
    expect(fakes.deviceSources.list()).toHaveLength(1);
    expect(fakes.uploadSettings.get()).toEqual({
      uploadAudio: true,
      useMobileData: false,
      keepAudioDays: 30,
    });
    expect(fakes.session.get()).toBeNull();
    expect(
      await fakes.api.createRecording({
        sourceKind: 'mic',
        sourceName: 'm',
        externalId: 'e',
        title: 't',
        recordedAt: '2026-12-05T07:15:00+07:00',
        durationMs: 1,
        sendToWebhooks: true,
        phoneName: 'p',
        language: 'en',
        engine: 'fake',
        segments: [],
      }),
    ).toEqual({ id: 'server-1', created: true });
    fakes.pipeline.kick();
    expect(fakes.pipeline.kicks).toBe(1);
  });
});

describe('fake device sources registry', () => {
  const plaud = { sourceKind: 'plaud', id: 'p1', name: 'Recorder' } as const;

  it('forget removes the source and notifies', async () => {
    const registry = createFakeDeviceSources();
    const source = registry.add(plaud);
    let calls = 0;
    registry.subscribe(() => calls++);

    await source.forget();

    expect(registry.list()).toEqual([]);
    expect(registry.get('p1')).toBeUndefined();
    expect(calls).toBe(1);
  });

  it('setSettings notifies registry subscribers', async () => {
    const registry = createFakeDeviceSources();
    const source = registry.add(plaud);
    let calls = 0;
    registry.subscribe(() => calls++);

    await source.setSettings({ deleteAfterCopy: true });

    expect(source.settings().deleteAfterCopy).toBe(true);
    expect(calls).toBe(1);
  });

  it('add notifies once and is idempotent', () => {
    const registry = createFakeDeviceSources();
    let calls = 0;
    registry.subscribe(() => calls++);
    registry.add(plaud);
    registry.add(plaud);

    expect(calls).toBe(1);
  });

  it('protocol version defaults to 20 and 30 is unsupported', () => {
    const registry = createFakeDeviceSources();

    expect(registry.add(plaud)).toMatchObject({ protocolVersion: 20, supported: true });
    expect(registry.add({ ...plaud, id: 'p2', protocolVersion: 30 })).toMatchObject({
      protocolVersion: 30,
      supported: false,
    });
  });
});

describe('fake speakers api', () => {
  it('get gives a done view with four speakers, one unnamed, and speaker ids on the segments', async () => {
    const { speakers, segments } = await createFakeSpeakersApi().get('server-1');

    expect(speakers.state).toBe('done');
    expect(speakers.rows).toHaveLength(4);
    expect(speakers.rows.filter((r) => r.name === null)).toHaveLength(1);
    const ids = new Set(speakers.rows.map((r) => r.id));
    expect(segments.length).toBeGreaterThan(0);
    expect(segments.every((s) => s.speakerId !== null && ids.has(s.speakerId))).toBe(true);
  });

  it('name changes that speaker label in the next get', async () => {
    const api = createFakeSpeakersApi();
    const unnamed = (await api.get('server-1')).speakers.rows.find((r) => r.name === null)!;

    await api.name('server-1', unnamed.id, 'Priya Nair');

    const row = (await api.get('server-1')).speakers.rows.find((r) => r.id === unnamed.id)!;
    expect(row).toMatchObject({ name: 'Priya Nair', label: 'Priya Nair', initials: 'PN' });
  });

  it('names filters by prefix', async () => {
    const api = createFakeSpeakersApi();

    expect((await api.names('le')).map((n) => n.name)).toEqual(['Lena Fischer']);
    expect(await api.names('zz')).toEqual([]);
    expect((await api.names('')).length).toBeGreaterThan(1);
  });

  it.each(['get', 'name', 'names'] as const)(
    '%s can be told to reject with an ApiFailure',
    async (method) => {
      const api = createFakeSpeakersApi();
      const failure = new ApiFailure('offline');
      api.failWith(method, failure);
      const call = () =>
        method === 'get'
          ? api.get('s')
          : method === 'name'
            ? api.name('s', 'speaker-1', 'X')
            : api.names('a');

      await expect(call()).rejects.toBe(failure);
      api.failWith(method, null);
      await expect(call()).resolves.toBeDefined();
    },
  );
});

describe('fake pending names', () => {
  const item = { serverId: 's1', speakerId: 'a', name: 'Mara' };

  it('add, list and remove', async () => {
    const names = createFakePendingNames();
    await names.add(item);
    await names.add({ serverId: 's1', speakerId: 'b', name: 'Lena' });

    expect((await names.list()).map((n) => n.name)).toEqual(['Mara', 'Lena']);
    await names.remove(item);
    expect((await names.list()).map((n) => n.name)).toEqual(['Lena']);
  });

  it('a second name for the same speaker replaces the first', async () => {
    const names = createFakePendingNames();
    await names.add(item);
    await names.add({ ...item, name: 'Mara Okafor' });

    expect(await names.list()).toEqual([{ ...item, name: 'Mara Okafor' }]);
  });

  it('subscribe notifies on add and remove until unsubscribed', async () => {
    const names = createFakePendingNames();
    let calls = 0;
    const unsubscribe = names.subscribe(() => calls++);
    await names.add(item);
    await names.remove(item);
    expect(calls).toBe(2);

    unsubscribe();
    await names.add(item);
    expect(calls).toBe(2);
  });
});
