import { afterEach, describe, expect, it, vi } from 'vitest';
import type { BleLink } from '../core/plaud/BleLink';
import { createMemoryRepo } from '../core/recordings/memoryRepo';
import { makeContainer, makeOggOpus } from './container/testing/makeContainer';
import { CMD_DELETE } from './protocol/codec';
import { PlaudCopyError, PlaudSilentDeviceError, createPlaudSource } from './PlaudSource';
import {
  createMemoryCopyFiles,
  createMemoryDeviceSettings,
  type MemoryCopyFiles,
} from './PlaudSourceTestKit';
import {
  createFakePlaudDevice,
  type FakePlaudDevice,
  type FakeRecording,
} from './testing/FakePlaudDevice';
import { createFakePlaudKeyStore } from './unlock/fakePlaudKeyStore';

const SERIAL = '8810000000000001';
const IDS = [1_765_000_000, 1_765_100_000];
const ogg = makeOggOpus(120);
const account = createFakePlaudDevice({ recordings: [] }).keys;
// Built once: the container's header holds randomly padded RSA output, so a cut copy resumes only against the same bytes.
const served = new Map(IDS.map((id) => [id, makeContainer(ogg, account)]));
const containers = (ids: number[]): FakeRecording[] =>
  ids.map((id) => ({ id, bytes: served.get(id)! }));

interface RigOptions {
  files?: MemoryCopyFiles | ReturnType<typeof createMemoryCopyFiles>;
  ids?: number[];
  wrapLink?: (link: BleLink, device: FakePlaudDevice) => BleLink;
  session?: { replyTimeoutMs: number };
}

// Every connect is a fresh recorder, because the fake serves one connection. The next recorder is made and its keys
// stored as soon as the previous one is taken, as a re-pair would: a sync reads the keys before it connects. All of
// them serve the same account key.
function rig(options: RigOptions = {}) {
  const repo = createMemoryRepo();
  const files = options.files ?? createMemoryCopyFiles();
  const keyStore = createFakePlaudKeyStore();
  const settings = createMemoryDeviceSettings();
  const devices: FakePlaudDevice[] = [];
  let kicks = 0;
  const makeDevice = () => {
    const device = createFakePlaudDevice({
      initialMaxWrite: 247,
      recordings: containers(options.ids ?? IDS),
    });
    void keyStore.set(device.keys);
    return device;
  };
  let next = makeDevice();
  const source = createPlaudSource({
    discovered: { sourceKind: 'plaud', id: SERIAL, name: 'Voice recorder', protocolVersion: 20 },
    keyStore,
    repo,
    files,
    settings,
    pipeline: { kick: () => void (kicks += 1) },
    session: options.session,
    connect: async () => {
      const device = next;
      devices.push(device);
      next = makeDevice();
      return options.wrapLink?.(device.link, device) ?? device.link;
    },
  });
  return { source, repo, files, settings, devices, kicks: () => kicks };
}

const noProgress = () => undefined;
const signal = () => new AbortController().signal;

afterEach(() => vi.useRealTimers());

describe('plaudSource', () => {
  it('plaudSource: copies new recordings once', async () => {
    const { source, repo, files, devices, kicks } = rig();

    expect(await source.syncNew(signal(), noProgress)).toEqual({ copied: 2 });

    const rows = await repo.list({ sourceKind: 'plaud' });
    expect(rows.map((r) => r.externalId).sort()).toEqual(IDS.map((id) => `${SERIAL}:${id}`));
    for (const row of rows) {
      expect(row).toMatchObject({ stage: 'queued', sourceName: 'Recorder', durationMs: 2400 });
      expect(row.title).toMatch(/^Recorder · \d+ \w{3} \d{2}:\d{2}$/);
      expect(files.files.get(row.audioUri!)).toEqual(ogg);
    }
    expect([...files.files.keys()].filter((k) => k.endsWith('.part'))).toEqual([]);
    expect(kicks()).toBe(2);

    expect(await source.syncNew(signal(), noProgress)).toEqual({ copied: 0 });
    expect(devices[1].syncStarts).toEqual([]);
    expect(await repo.list({ sourceKind: 'plaud' })).toHaveLength(2);
  });

  it('plaudSource: resumes a cut copy from offset', async () => {
    const files = createMemoryCopyFiles();
    const { source, repo, devices } = rig({ files, ids: [IDS[0]] });
    const whole = served.get(IDS[0])!;
    await files.append(files.uriFor(`${SERIAL}-${IDS[0]}`, 'part'), whole.slice(0, 700));

    expect(await source.syncNew(signal(), noProgress)).toEqual({ copied: 1 });

    expect(devices[0].syncStarts).toEqual([{ id: IDS[0], start: 700, end: whole.length }]);
    const [row] = await repo.list();
    expect(files.files.get(row.audioUri!)).toEqual(ogg);
  });

  it('plaudSource: disconnect keeps the .part file', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const files = createMemoryCopyFiles();
    let dropped = false;
    const { source, repo } = rig({
      files,
      ids: [IDS[0]],
      // The link goes quiet after the sync head and two data packets, and refuses writes from then on.
      wrapLink: (link, device) => {
        let seen = 0;
        return {
          ...link,
          subscribe: (listener) =>
            link.subscribe((bytes) => {
              if (device.syncStarts.length > 0 && ++seen > 3) {
                dropped = true;
                return;
              }
              listener(bytes);
            }),
          write: async (bytes, options) => {
            if (dropped) throw new Error('link lost');
            await link.write(bytes, options);
          },
        };
      },
    });

    const run = source.syncNew(signal(), noProgress);
    const failed = expect(run).rejects.toThrow('link lost');
    while (!dropped) await new Promise((resolve) => setImmediate(resolve));
    await vi.advanceTimersByTimeAsync(30_000);
    await failed;

    const part = files.uriFor(`${SERIAL}-${IDS[0]}`, 'part');
    expect(await files.size(part)).toBe(200);
    expect(files.files.get(part)).toEqual(served.get(IDS[0])!.slice(0, 200));
    expect(await repo.list()).toEqual([]);
  });

  it('plaudSource: delete only when switch on and verified', async () => {
    const off = rig();
    await off.source.syncNew(signal(), noProgress);
    expect(off.devices[0].commands).not.toContain(CMD_DELETE);
    expect(off.devices[0].recordings).toHaveLength(2);

    const on = rig();
    await on.source.setSettings({ deleteAfterCopy: true });
    expect(on.settings.saved.get(SERIAL)).toEqual({ deleteAfterCopy: true, backgroundCopy: true });
    await on.source.syncNew(signal(), noProgress);
    expect(on.devices[0].commands.filter((c) => c === CMD_DELETE)).toHaveLength(2);
    expect(on.devices[0].recordings).toEqual([]);
    expect(await on.repo.list({ sourceKind: 'plaud' })).toHaveLength(2);
  });

  it('plaudSource: verification failure skips delete', async () => {
    const real = createMemoryCopyFiles();
    // The saved .opus file reports one byte less than was written.
    const files = {
      ...real,
      size: async (uri: string) => (await real.size(uri)) - (uri.endsWith('.opus') ? 1 : 0),
    };
    const { source, repo, devices } = rig({ files });
    await source.setSettings({ deleteAfterCopy: true });

    const run = source.syncNew(signal(), noProgress);

    await expect(run).rejects.toBeInstanceOf(PlaudCopyError);
    expect(devices[0].commands).not.toContain(CMD_DELETE);
    expect(devices[0].recordings).toHaveLength(2);
    expect(await repo.list()).toEqual([]);
    expect([...real.files.keys()]).toEqual([]);
  });

  it('plaudSource: maps a silent handshake to a clear error', async () => {
    const { source } = rig({
      session: { replyTimeoutMs: 50 },
      // Replies after the first command are dropped, as the Note does for a wrong token.
      wrapLink: (link, device) => ({
        ...link,
        subscribe: (listener) =>
          link.subscribe((bytes) => {
            if (device.commands.length === 0) listener(bytes);
          }),
      }),
    });

    await expect(source.syncNew(signal(), noProgress)).rejects.toBeInstanceOf(
      PlaudSilentDeviceError,
    );
  });

  it('plaud source: forget removes partial files', async () => {
    const files = createMemoryCopyFiles();
    const { source } = rig({ files });
    const mine = [IDS[0], IDS[1]].map((id) => files.uriFor(`${SERIAL}-${id}`, 'part'));
    const other = files.uriFor('8810000000000002-1', 'part');
    const finished = files.uriFor(`${SERIAL}-${IDS[0]}`, 'opus');
    for (const uri of [...mine, other, finished]) await files.append(uri, new Uint8Array([1, 2]));

    await source.forget();

    expect([...files.files.keys()].sort()).toEqual([finished, other].sort());
  });

  it('plaud source: settings changed before the saved ones load are kept', async () => {
    const settings = createMemoryDeviceSettings();
    settings.saved.set(SERIAL, { deleteAfterCopy: false, backgroundCopy: false });
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => (release = resolve));
    const source = createPlaudSource({
      discovered: { sourceKind: 'plaud', id: SERIAL, name: 'Voice recorder', protocolVersion: 20 },
      keyStore: createFakePlaudKeyStore(),
      repo: createMemoryRepo(),
      files: createMemoryCopyFiles(),
      settings: {
        ...settings,
        load: async (serial) => (await held, settings.saved.get(serial) ?? null),
      },
      pipeline: { kick: () => undefined },
      connect: async () => {
        throw new Error('not used');
      },
    });

    await source.setSettings({ deleteAfterCopy: true });
    release();
    await new Promise((resolve) => setImmediate(resolve));

    expect(source.settings()).toEqual({ deleteAfterCopy: true, backgroundCopy: true });
  });

  it('plaud source: skips recordings deleted on the phone', async () => {
    const { source, repo, files, devices } = rig();
    await source.syncNew(signal(), noProgress);
    const [first] = await repo.list({ sourceKind: 'plaud' });
    await repo.softDelete(first.id);
    const started = devices[1]?.syncStarts.length ?? 0;

    expect(await source.syncNew(signal(), noProgress)).toEqual({ copied: 0 });

    expect(devices[1].syncStarts).toHaveLength(started);
    expect(await repo.list({ sourceKind: 'plaud' })).toHaveLength(1);
    expect([...files.files.keys()].filter((k) => k.endsWith('.part'))).toEqual([]);
  });

  it('plaud source: unlock records the recorder as paired and tells the registry', async () => {
    const settings = createMemoryDeviceSettings();
    const onSettings = vi.fn();
    const source = createPlaudSource({
      discovered: { sourceKind: 'plaud', id: SERIAL, name: 'Voice recorder', protocolVersion: 20 },
      keyStore: createFakePlaudKeyStore(),
      repo: createMemoryRepo(),
      files: createMemoryCopyFiles(),
      settings,
      pipeline: { kick: () => undefined },
      unlock: async () => createFakePlaudDevice({ recordings: [] }).keys,
      hooks: { onSettings },
      connect: async () => {
        throw new Error('not used');
      },
    });

    await source.unlock({ email: 'a@b.c', password: 'x' });

    expect(await settings.serials()).toEqual([SERIAL]);
    expect(onSettings).toHaveBeenCalledTimes(1);
  });
});
