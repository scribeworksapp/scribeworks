import { mkdtemp, readFile, rm, writeFile, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { windowStoreContract } from '../core/speakers/windowStore.contract';
import { createFileWindowStore, type WindowFiles } from './fileWindowStore';

const roots: string[] = [];

// Real files in a temp folder, so the store is tested against the same path layout the phone uses.
async function nodeFiles(): Promise<WindowFiles & { dir: string }> {
  const root = await mkdtemp(join(tmpdir(), 'speaker-windows-'));
  roots.push(root);
  const dir = join(root, 'speaker-windows');
  const path = (id: string) => join(dir, `${id}.json`);
  return {
    dir,
    async read(id) {
      try {
        return await readFile(path(id), 'utf8');
      } catch {
        return null;
      }
    },
    async write(id, text) {
      await mkdir(dir, { recursive: true });
      await writeFile(path(id), text);
    },
    async remove(id) {
      await rm(path(id), { force: true });
    },
  };
}

afterAll(async () => {
  await Promise.all(roots.map((r) => rm(r, { recursive: true, force: true })));
});

describe('file window store', () => {
  it('passes the window store contract', async () => {
    // The contract's make() is synchronous, so the folder is made first and each store gets its own.
    const files = await Promise.all(Array.from({ length: 8 }, nodeFiles));
    let next = 0;
    expect(await windowStoreContract(() => createFileWindowStore(files[next++]!))).toEqual([]);
  });

  it('keeps concurrent appends', async () => {
    const store = createFileWindowStore(await nodeFiles());
    const window = (index: number) => ({
      index,
      startMs: 0,
      endMs: 1,
      turns: [],
      speakers: [],
    });
    await Promise.all([0, 1, 2, 3].map((i) => store.append('a', window(i))));
    expect((await store.load('a')).map((w) => w.index)).toEqual([0, 1, 2, 3]);
  });
});
