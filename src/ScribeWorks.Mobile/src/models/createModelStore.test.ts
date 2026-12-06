import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  createModelStore,
  type DownloadPort,
  type ModelFilesPort,
  type ModelSettings,
  type SettingsPort,
} from './createModelStore';
import type { CatalogModel } from './modelCatalog';

const sha = (text: string) => createHash('sha256').update(text).digest('hex');

// Two small files; `bad` corrupts the second so its checksum fails.
const content = { 'a.onnx': 'AAAAAAAAAA', 'tokens.txt': 'tokens' };
const model: CatalogModel = {
  info: { id: 'm1', name: 'Model one', sizeLabel: '1 MB', languages: 'multi' },
  files: Object.entries(content).map(([name, text]) => ({
    role: name === 'tokens.txt' ? 'tokens' : 'encoder',
    name,
    url: `https://example.test/${name}`,
    bytes: text.length,
    sha256: sha(text),
  })),
};
const other: CatalogModel = { ...model, info: { ...model.info, id: 'm2', languages: 'en' } };

function setup(options: { corrupt?: string; saved?: ModelSettings } = {}) {
  const disk = new Map<string, string>();
  let saved: ModelSettings | null = options.saved ?? null;
  const calls: { url: string; resume: boolean }[] = [];
  const files: ModelFilesPort = {
    exists: async (path) => disk.has(path),
    remove: async (path) => {
      for (const key of [...disk.keys()])
        if (key === path || key.startsWith(`${path}/`)) disk.delete(key);
    },
    move: async (from, to) => {
      disk.set(to, disk.get(from) ?? '');
      disk.delete(from);
    },
    ensureDirectory: async () => undefined,
    sha256: async (path) => sha(disk.get(path) ?? ''),
  };
  const downloads: DownloadPort = {
    async download(url, dest, { resume, onProgress, signal }) {
      calls.push({ url, resume });
      const name = url.split('/').pop() as string;
      let text = content[name as keyof typeof content];
      if (name === options.corrupt) text = 'garbage';
      const have = resume ? (disk.get(dest) ?? '') : '';
      onProgress(have.length);
      if (signal.aborted) {
        disk.set(dest, text.slice(0, 4));
        const error = new Error('paused');
        error.name = 'AbortError';
        throw error;
      }
      disk.set(dest, have + text.slice(have.length));
      onProgress(text.length);
    },
  };
  const settings: SettingsPort = {
    load: async () => saved,
    save: async (next) => {
      saved = next;
    },
  };
  const store = () =>
    createModelStore({ catalog: [model, other], root: '/models', files, downloads, settings });
  return { disk, calls, store, saved: () => saved };
}

describe('modelStore', () => {
  it('downloads, verifies, ready', async () => {
    const { disk, store } = setup();
    const s = store();
    const progress: number[] = [];
    const result = await s.ensure('m1', (f) => progress.push(f), new AbortController().signal);
    expect(s.state('m1')).toEqual({ status: 'ready', progress: 1 });
    expect(result.files).toEqual({ encoder: '/models/m1/a.onnx', tokens: '/models/m1/tokens.txt' });
    expect(disk.get('/models/m1/a.onnx')).toBe('AAAAAAAAAA');
    expect([...disk.keys()].some((k) => k.endsWith('.part'))).toBe(false);
    expect(progress.at(-1)).toBe(1);
    expect(progress).toEqual([...progress].sort((a, b) => a - b));
    // A fresh store finds it on disk without downloading.
    const again = store();
    await again.ensure('m1', () => undefined, new AbortController().signal);
    expect(again.state('m1').status).toBe('ready');
  });

  it('checksum mismatch fails and cleans up', async () => {
    const { disk, store } = setup({ corrupt: 'tokens.txt' });
    const s = store();
    await expect(s.ensure('m1', () => undefined, new AbortController().signal)).rejects.toThrow(
      /checksum/,
    );
    expect(s.state('m1').status).toBe('failed');
    expect(disk.size).toBe(0);
  });

  it('resumes a partial download', async () => {
    const { calls, disk, store } = setup();
    const s = store();
    const controller = new AbortController();
    controller.abort();
    await expect(s.ensure('m1', () => undefined, controller.signal)).rejects.toThrow();
    expect(s.state('m1').status).toBe('missing');
    expect(disk.get('/models/m1/a.onnx.part')).toBe('AAAA');

    await s.ensure('m1', () => undefined, new AbortController().signal);
    expect(calls.map((c) => c.resume)).toEqual([false, true, false]);
    expect(disk.get('/models/m1/a.onnx')).toBe('AAAAAAAAAA');
    expect(s.state('m1').status).toBe('ready');
  });

  it('cancel stops a running download, returns to missing and keeps the partial file', async () => {
    const { calls, disk, store } = setup();
    const s = store();
    const running = s.ensure('m1', () => undefined, new AbortController().signal);
    // Cancel as soon as the download starts, before its first file is fetched.
    const off = s.subscribe(() => {
      if (s.state('m1').status === 'downloading') s.cancel('m1');
    });
    await expect(running).rejects.toThrow();
    off();
    expect(s.state('m1').status).toBe('missing');
    expect(disk.get('/models/m1/a.onnx.part')).toBe('AAAA');

    await s.ensure('m1', () => undefined, new AbortController().signal);
    expect(calls.map((c) => c.resume)).toContain(true);
    expect(s.state('m1').status).toBe('ready');
  });

  it('cancel with nothing downloading does nothing', async () => {
    const { store } = setup();
    const s = store();
    s.cancel('m1');
    expect(s.state('m1').status).toBe('missing');
  });

  it('selection and language persist', async () => {
    const { store } = setup();
    const s = store();
    expect(s.selectedId()).toBe('m1');
    await s.select('m2');
    await s.setLanguage('th');
    const restored = store();
    await restored.ensure('m2', () => undefined, new AbortController().signal);
    expect(restored.selectedId()).toBe('m2');
    expect(restored.language()).toBe('th');
  });
});
