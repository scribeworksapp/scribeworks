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
import {
  createFakeModelStore,
  createFakePowerPolicy,
  createFakeTranscriber,
} from './transcribe/fakeTranscribe';
import type { ModelStore } from './transcribe/ModelStore';
import type { PowerPolicy } from './transcribe/PowerPolicy';
import type { Transcriber } from './transcribe/Transcriber';
import { createFakeRecordingsApi, createFakeUploadSettings } from './upload/fakeUpload';
import type { RecordingsApi } from './upload/RecordingsApi';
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
    name: 'Plaud',
  }) satisfies DeviceSource,
  sources: createFakeSources() satisfies SourcesRegistry,
  pipeline: createFakePipeline() satisfies Pipeline,
  transcribeStage: createFakeTranscribeStage() satisfies Stage,
  uploadStage: createFakeUploadStage() satisfies Stage,
  ble: createFakeBleLink() satisfies BleLink,
  keys: createFakePlaudKeys() satisfies PlaudKeys,
};

describe('fakes', () => {
  it('every C6 interface has a fake that type-checks against it', async () => {
    expect(Object.keys(fakes)).toHaveLength(18);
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
