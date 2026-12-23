import { mkdir, mkdtemp, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { HeadStart } from '../core/headStart/HeadStart';
import { headStartStoreContract } from '../core/headStart/headStartStore.contract';
import { createFileHeadStartStore, type HeadStartFiles } from './fileHeadStartStore';

const roots: string[] = [];

// Real files in a temp folder, so the store is tested against the same names the phone uses.
async function nodeFiles(): Promise<HeadStartFiles & { dir: string }> {
  const root = await mkdtemp(join(tmpdir(), 'head-starts-'));
  roots.push(root);
  const dir = join(root, 'head-starts');
  await mkdir(dir);
  return {
    dir,
    async read(name) {
      try {
        return await readFile(join(dir, name), 'utf8');
      } catch {
        return null;
      }
    },
    write: (name, text) => writeFile(join(dir, name), text),
    move: (from, to) => rename(join(dir, from), join(dir, to)),
    remove: (name) => rm(join(dir, name), { force: true }),
    names: () => readdir(dir),
  };
}

afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

const record = (coveredToMs: number): HeadStart => ({
  version: 1,
  recordingId: 'a',
  cut: 'none',
  windows: [],
  modelId: 'parakeet',
  pieces: [],
  coveredToMs,
  decodeMs: 0,
  vocabularyHints: false,
});

describe('file head start store', () => {
  it('passes the head start store contract', async () => {
    const files = await Promise.all(Array.from({ length: 4 }, nodeFiles));
    let next = 0;
    expect(await headStartStoreContract(() => createFileHeadStartStore(files[next++]!))).toEqual(
      [],
    );
  });

  it('FileHeadStartStore_WhenFileIsBroken_LoadsNull', async () => {
    const files = await nodeFiles();
    const store = createFileHeadStartStore(files);
    await files.write('a.json', '{"version":1,"recor');
    expect(await store.load('a')).toBeNull();
    await files.write('a.json', JSON.stringify({ ...record(1), version: 2 }));
    expect(await store.load('a')).toBeNull();
    await files.write('a.json', 'null');
    expect(await store.load('a')).toBeNull();
  });

  it('FileHeadStartStore_WhenKilledBeforeTheMove_KeepsTheOlderRecord', async () => {
    const files = await nodeFiles();
    await createFileHeadStartStore(files).save(record(100));
    const killed: HeadStartFiles = {
      ...files,
      move: async () => {
        throw new Error('killed');
      },
    };
    await expect(createFileHeadStartStore(killed).save(record(200))).rejects.toThrow('killed');

    const restarted = createFileHeadStartStore(files);
    expect((await restarted.load('a'))?.coveredToMs).toBe(100);
    expect(await restarted.ids()).toEqual(['a']);
  });

  it('FileHeadStartStore_WhenKilledInTheMove_ReadsTheTmp', async () => {
    const files = await nodeFiles();
    await createFileHeadStartStore(files).save(record(100));
    // The iPhone move deletes the target first.
    const killed: HeadStartFiles = {
      ...files,
      move: async (_from, to) => {
        await files.remove(to);
        throw new Error('killed');
      },
    };
    await expect(createFileHeadStartStore(killed).save(record(200))).rejects.toThrow('killed');

    const restarted = createFileHeadStartStore(files);
    expect((await restarted.load('a'))?.coveredToMs).toBe(200);
    expect(await restarted.ids()).toEqual([]);
  });

  it('clear removes the .tmp before the .json, so a kill in between cannot bring the record back', async () => {
    const files = await nodeFiles();
    const store = createFileHeadStartStore(files);
    await store.save(record(100));
    await files.write('a.json.tmp', JSON.stringify(record(200)));
    const removed: string[] = [];
    await createFileHeadStartStore({
      ...files,
      remove: async (name) => {
        removed.push(name);
        await files.remove(name);
      },
    }).clear('a');
    expect(removed).toEqual(['a.json.tmp', 'a.json']);
  });

  it('keeps concurrent saves one after another and clears both files', async () => {
    const files = await nodeFiles();
    const store = createFileHeadStartStore(files);
    await Promise.all([1, 2, 3].map((n) => store.save(record(n))));
    expect((await store.load('a'))?.coveredToMs).toBe(3);
    await files.write('a.json.tmp', '{}');
    await store.clear('a');
    expect(await files.names()).toEqual([]);
  });
});
