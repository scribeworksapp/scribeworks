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
  info: {
    id: 'm1',
    name: 'Model one',
    shortName: 'One',
    sizeLabel: '1 MB',
    engine: 'whisper',
    languages: ['en', 'th'],
  },
  files: Object.entries(content).map(([name, text]) => ({
    role: name === 'tokens.txt' ? 'tokens' : 'encoder',
    name,
    url: `https://example.test/${name}`,
    bytes: text.length,
    sha256: sha(text),
  })),
};
const other: CatalogModel = {
  ...model,
  info: { ...model.info, id: 'm2', engine: 'nemo_transducer', languages: ['en'] },
};

function setup(options: { corrupt?: string; saved?: unknown } = {}) {
  const disk = new Map<string, string>();
  let saved: unknown = options.saved ?? null;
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
    load: async () => saved as ModelSettings | null,
    save: async (next) => {
      saved = next;
    },
  };
  const store = () =>
    createModelStore({ catalog: [model, other], root: '/models', files, downloads, settings });
  return { disk, calls, store, saved: () => saved };
}

describe('modelStore', () => {
  it('whenLoaded resolves after the saved choice and the models on disk are read', async () => {
    const { disk, store } = setup({ saved: { selected: 'm2', languages: [] } });
    disk.set('/models/m1/a.onnx', 'x');
    disk.set('/models/m1/tokens.txt', 'x');
    const s = store();
    expect(s.state('m1').status).toBe('missing');
    await s.whenLoaded();
    expect(s.state('m1').status).toBe('ready');
    expect(s.selectedId()).toBe('m2');
  });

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

  it('selection and the language list persist', async () => {
    const { store } = setup();
    const s = store();
    expect(s.selectedId()).toBe('m1');
    await s.select('m2');
    await s.setLanguages([
      { code: 'th', on: true },
      { code: 'en', on: false },
    ]);
    const restored = store();
    await restored.ensure('m2', () => undefined, new AbortController().signal);
    expect(restored.selectedId()).toBe('m2');
    expect(restored.languages()).toEqual([
      { code: 'th', on: true },
      { code: 'en', on: false },
    ]);
  });

  it('turns a saved language of detect into an empty list', async () => {
    const { store } = setup({ saved: { selected: 'm1', language: 'detect' } });
    const s = store();
    await s.select('m1');
    expect(s.languages()).toEqual([]);
  });

  it('turns a saved language of th into a list with Thai on', async () => {
    const { store } = setup({ saved: { selected: 'm2', language: 'th' } });
    const s = store();
    await s.select('m2');
    expect(s.languages()).toEqual([{ code: 'th', on: true }]);
  });

  it('keeps a saved list, dropping codes the language table lacks', async () => {
    const { store } = setup({
      saved: {
        selected: 'm1',
        languages: [
          { code: 'en', on: true },
          { code: 'xx', on: true },
          { code: 'th', on: false },
        ],
      },
    });
    const s = store();
    await s.select('m1');
    expect(s.languages()).toEqual([
      { code: 'en', on: true },
      { code: 'th', on: false },
    ]);
  });

  it('turns a file with no language into an empty list', async () => {
    const { store } = setup({ saved: { selected: 'm1' } });
    const s = store();
    await s.select('m1');
    expect(s.languages()).toEqual([]);
  });

  it('returns the same array until the list changes', async () => {
    const { store } = setup();
    const s = store();
    await s.select('m1');
    const first = s.languages();
    expect(s.languages()).toBe(first);
    await s.select('m2');
    expect(s.languages()).toBe(first);
    const next = [{ code: 'en', on: true }];
    await s.setLanguages(next);
    expect(s.languages()).toBe(next);
    expect(s.languages()).toBe(next);
  });

  it('gives the files the engine of their model', async () => {
    const { store } = setup();
    const s = store();
    const result = await s.ensure('m2', () => undefined, new AbortController().signal);
    expect(result.engine).toBe('nemo_transducer');
  });
});
