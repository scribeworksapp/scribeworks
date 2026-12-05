import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { IMPORT_REJECTED_MESSAGE } from './acceptImport';
import {
  createFileSource,
  UnreadableAudioError,
  type FilePorts,
  type PickedFile,
} from './fileSource';

function bytes(length: number, seed: number): Uint8Array {
  return Uint8Array.from({ length }, (_, i) => (i * 7 + seed) % 256);
}

function fakePorts(files: Record<string, { data: Uint8Array; durationMs: number }>) {
  const removed: string[] = [];
  const copied = new Map<string, { data: Uint8Array; durationMs: number }>();
  let next: PickedFile | null = null;
  const ports: FilePorts = {
    pick: async () => next,
    copyIntoStorage: async (file) => {
      const uri = `file:///imports/${copied.size + 1}`;
      copied.set(uri, files[file.uri]);
      return { uri, size: files[file.uri].data.length, modifiedAtMs: null };
    },
    readHead: async (uri, length) => copied.get(uri)!.data.slice(0, length),
    durationMs: async (uri) => copied.get(uri)!.durationMs,
    sha256Hex: async (data) => createHash('sha256').update(data).digest('hex'),
    remove: async (uri) => {
      removed.push(uri);
    },
  };
  return {
    ports,
    removed,
    copied,
    pickNext: (file: PickedFile | null) => {
      next = file;
    },
  };
}

const now = () => new Date(2026, 11, 5, 7, 15, 0);

describe('fileSource', () => {
  it('same file twice has the same externalId', async () => {
    const data = bytes(2_000_000, 3);
    const { ports } = fakePorts({ 'a/memo.m4a': { data, durationMs: 61_000 } });
    const source = createFileSource(ports, now);
    const file = { uri: 'a/memo.m4a', name: 'memo.m4a', mimeType: 'audio/mp4' };

    const first = await source.fromFile(file);
    const second = await source.fromFile({ ...file, name: 'renamed.m4a' });

    expect(second.externalId).toBe(first.externalId);
    expect(first.externalId).toMatch(/^[0-9a-f]{64}:2000000$/);
  });

  it('a different file has a different externalId', async () => {
    const { ports } = fakePorts({
      'a/one.m4a': { data: bytes(100, 1), durationMs: 1000 },
      'a/two.m4a': { data: bytes(100, 2), durationMs: 1000 },
    });
    const source = createFileSource(ports, now);

    const one = await source.fromFile({ uri: 'a/one.m4a', name: 'one.m4a' });
    const two = await source.fromFile({ uri: 'a/two.m4a', name: 'two.m4a' });

    expect(two.externalId).not.toBe(one.externalId);
  });

  it('describes the copy as a file source with the length and a title from the name', async () => {
    const { ports } = fakePorts({ 'a/memo.m4a': { data: bytes(10, 1), durationMs: 61_400 } });

    const audio = await createFileSource(ports, now).fromFile({
      uri: 'a/memo.m4a',
      name: 'memo.m4a',
      mimeType: 'audio/mp4',
    });

    expect(audio).toMatchObject({
      sourceKind: 'file',
      sourceName: 'File',
      durationMs: 61_400,
      mimeType: 'audio/mp4',
      suggestedTitle: 'memo',
    });
    expect(audio.recordedAt).toMatch(/^2026-12-05T07:15:00[+-]\d{2}:\d{2}$/);
  });

  it('uses the file modified time as recordedAt', async () => {
    const { ports } = fakePorts({ 'a/memo.m4a': { data: bytes(10, 1), durationMs: 1000 } });
    const withTime: FilePorts = {
      ...ports,
      copyIntoStorage: async (file) => ({
        ...(await ports.copyIntoStorage(file)),
        modifiedAtMs: new Date(2026, 11, 2, 17, 12, 0).getTime(),
      }),
    };

    const audio = await createFileSource(withTime, now).fromFile({
      uri: 'a/memo.m4a',
      name: 'memo.m4a',
    });

    expect(audio.recordedAt).toMatch(/^2026-12-02T17:12:00/);
  });

  it('throws a typed error for a non-audio file and keeps no copy', async () => {
    const { ports, removed } = fakePorts({ 'a/notes.pdf': { data: bytes(10, 1), durationMs: 0 } });

    const error = await createFileSource(ports, now)
      .fromFile({ uri: 'a/notes.pdf', name: 'notes.pdf', mimeType: 'application/pdf' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UnreadableAudioError);
    expect((error as UnreadableAudioError).reason).toBe('not_audio');
    expect((error as UnreadableAudioError).message).toBe(IMPORT_REJECTED_MESSAGE);
    expect(removed).toEqual([]);
  });

  it.each([
    ['photo.jpg', 'image/jpeg'],
    ['data.bin', 'application/octet-stream'],
  ])('rejects %s (%s) without copying it', async (name, mimeType) => {
    const { ports, removed, copied } = fakePorts({
      [`a/${name}`]: { data: bytes(10, 1), durationMs: 5 },
    });

    const error = await createFileSource(ports, now)
      .fromFile({ uri: `a/${name}`, name, mimeType })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UnreadableAudioError);
    expect((error as UnreadableAudioError).reason).toBe('not_audio');
    expect(copied.size).toBe(0);
    expect(removed).toEqual([]);
  });

  it('takes an octet-stream .opus by its extension', async () => {
    const { ports } = fakePorts({ 'a/v.opus': { data: bytes(10, 1), durationMs: 5000 } });

    const audio = await createFileSource(ports, now).fromFile({
      uri: 'a/v.opus',
      name: 'v.opus',
      mimeType: 'application/octet-stream',
    });

    expect(audio.mimeType).toBe('audio/ogg');
  });

  it('throws a typed error and removes the copy when the audio cannot be measured', async () => {
    const { ports, removed } = fakePorts({ 'a/bad.mp3': { data: bytes(10, 1), durationMs: 0 } });

    const error = await createFileSource(ports, now)
      .fromFile({ uri: 'a/bad.mp3', name: 'bad.mp3', mimeType: 'audio/mpeg' })
      .catch((e: unknown) => e);

    expect(error).toBeInstanceOf(UnreadableAudioError);
    expect((error as UnreadableAudioError).reason).toBe('unreadable');
    expect(removed).toHaveLength(1);
  });

  it('pick resolves null when cancelled', async () => {
    const { ports, pickNext } = fakePorts({});
    pickNext(null);

    expect(await createFileSource(ports, now).pick()).toBeNull();
  });
});
