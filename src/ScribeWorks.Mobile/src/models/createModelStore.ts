import { languages as languageTable } from '../core/languages/languages';
import { defaultLanguage, type LanguageList } from '../core/languages/list';
import type {
  DownloadedFiles,
  DownloadInfo,
  ModelDownloads,
  ModelFiles,
  ModelInfo,
  ModelState,
  ModelStore,
} from '../core/transcribe/ModelStore';
import type { CatalogEntry, CatalogModel } from './modelCatalog';

// What the store needs from the device: files, a hasher, a resumable download and a place to keep two settings.
export interface ModelFilesPort {
  exists(path: string): Promise<boolean>;
  remove(path: string): Promise<void>;
  move(from: string, to: string): Promise<void>;
  ensureDirectory(path: string): Promise<void>;
  sha256(path: string): Promise<string>;
}

export interface DownloadPort {
  // Writes `url` to `dest`. With `resume` it continues the partial file at `dest` when it can. `onProgress` gets the
  // bytes written so far, the resumed part included. Rejects with an AbortError when `signal` aborts.
  download(
    url: string,
    dest: string,
    options: { resume: boolean; onProgress: (written: number) => void; signal: AbortSignal },
  ): Promise<void>;
}

export interface ModelSettings {
  selected: string;
  languages: LanguageList;
}

export interface SettingsPort<T = ModelSettings> {
  load(): Promise<T | null>;
  save(settings: T): Promise<void>;
}

export interface DownloadsDeps<I extends DownloadInfo> {
  catalog: CatalogEntry<I>[];
  root: string;
  files: ModelFilesPort;
  downloads: DownloadPort;
}

export interface ModelStoreDeps extends DownloadsDeps<ModelInfo> {
  catalog: CatalogModel[];
  settings: SettingsPort;
}

export interface SpeakerModelsDeps extends DownloadsDeps<DownloadInfo> {
  settings: SettingsPort<{ selected: string }>;
}

const partPath = (path: string) => `${path}.part`;

export function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

interface Persistence<I extends DownloadInfo, F> {
  // Reads the saved settings and returns the selected id they hold, if any.
  restore(): Promise<string | undefined>;
  persist(selected: string): Promise<void>;
  filesOf(model: I, paths: Record<string, string>): F;
}

// Downloading, verifying and selecting, the part both kinds of store share.
function createDownloads<I extends DownloadInfo, F extends DownloadedFiles>(
  deps: DownloadsDeps<I>,
  { restore, persist, filesOf }: Persistence<I, F>,
): { store: ModelDownloads<I, F>; initialised: Promise<void>; notify(): void } {
  const { catalog, root, files, downloads } = deps;
  const infos: I[] = catalog.map((m) => m.info);
  const states = new Map<string, ModelState>();
  const jobs = new Map<string, Promise<F>>();
  const stops = new Map<string, AbortController>();
  const listeners = new Set<() => void>();
  let selected = catalog[0].info.id;

  const notify = () => listeners.forEach((l) => l());
  const setState = (id: string, state: ModelState) => {
    states.set(id, state);
    notify();
  };
  const folder = (id: string) => `${root}/${id}`;
  const find = (id: string) => {
    const model = catalog.find((m) => m.info.id === id);
    if (!model) throw new Error(`Unknown model ${id}`);
    return model;
  };
  const modelFiles = (model: CatalogEntry<I>): F =>
    filesOf(
      model.info,
      Object.fromEntries(model.files.map((f) => [f.role, `${folder(model.info.id)}/${f.name}`])),
    );

  // Restores the settings and finds the models already on the phone.
  const initialised = (async () => {
    const saved = await restore();
    if (saved && catalog.some((m) => m.info.id === saved)) selected = saved;
    for (const model of catalog) {
      const path = (name: string) => `${folder(model.info.id)}/${name}`;
      let present = true;
      for (const file of model.files) present &&= await files.exists(path(file.name));
      if (present) states.set(model.info.id, { status: 'ready', progress: 1 });
    }
    notify();
  })();

  async function verified(path: string, sha256: string) {
    return (await files.sha256(path)) === sha256;
  }

  async function fetchModel(
    model: CatalogEntry<I>,
    onProgress: (fraction: number) => void,
    signal: AbortSignal,
  ): Promise<F> {
    const id = model.info.id;
    const total = model.files.reduce((sum, f) => sum + f.bytes, 0);
    const report = (done: number) => {
      const fraction = Math.min(done / total, 1);
      setState(id, { status: 'downloading', progress: fraction });
      onProgress(fraction);
    };
    setState(id, { status: 'downloading', progress: 0 });
    try {
      await files.ensureDirectory(folder(id));
      let done = 0;
      for (const file of model.files) {
        const target = `${folder(id)}/${file.name}`;
        const part = partPath(target);
        const base = done;
        if (await files.exists(target)) {
          if (await verified(target, file.sha256)) {
            done += file.bytes;
            report(done);
            continue;
          }
          await files.remove(target);
        }
        await downloads.download(file.url, part, {
          resume: await files.exists(part),
          onProgress: (written) => report(base + written),
          signal,
        });
        if (!(await verified(part, file.sha256))) {
          throw new Error(`${file.name} did not match its checksum`);
        }
        await files.move(part, target);
        done += file.bytes;
        report(done);
      }
    } catch (error) {
      if (isAbort(error)) {
        // Paused: the partial files stay so the next ensure() resumes them.
        setState(id, { status: 'missing', progress: 0 });
      } else {
        await files.remove(folder(id));
        setState(id, { status: 'failed', progress: 0 });
      }
      throw error;
    }
    setState(id, { status: 'ready', progress: 1 });
    return modelFiles(model);
  }

  const store: ModelDownloads<I, F> = {
    catalog: () => infos,
    selectedId: () => selected,
    async select(id) {
      await initialised;
      find(id);
      selected = id;
      notify();
      await persist(selected);
    },
    state: (id) => states.get(id) ?? { status: 'missing', progress: 0 },
    async ensure(id, onProgress, signal) {
      await initialised;
      const model = find(id);
      if (states.get(id)?.status === 'ready') {
        onProgress(1);
        return modelFiles(model);
      }
      const running = jobs.get(id);
      if (running) return running;
      // The store's own controller, so cancel() can stop the job; the caller's signal stops it too.
      const stop = new AbortController();
      const abort = () => stop.abort();
      if (signal.aborted) abort();
      signal.addEventListener('abort', abort, { once: true });
      stops.set(id, stop);
      const job = fetchModel(model, onProgress, stop.signal).finally(() => {
        signal.removeEventListener('abort', abort);
        stops.delete(id);
        jobs.delete(id);
      });
      jobs.set(id, job);
      return job;
    },
    cancel: (id) => stops.get(id)?.abort(),
    subscribe(listener) {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
  return { store, initialised, notify };
}

const known = new Set(languageTable.map((language) => language.code));

// The list a saved file holds: the old single `language` becomes a list of one, and codes the table lacks are dropped.
function savedLanguages(saved: unknown): LanguageList {
  const value = saved as { languages?: unknown; language?: unknown };
  if (Array.isArray(value.languages)) {
    const seen = new Set<string>();
    return value.languages.flatMap((item: unknown) => {
      const { code, on } = (item ?? {}) as { code?: unknown; on?: unknown };
      if (typeof code !== 'string' || !known.has(code) || seen.has(code)) return [];
      seen.add(code);
      return [{ code, on: on === true }];
    });
  }
  return typeof value.language === 'string' && known.has(value.language)
    ? [{ code: value.language, on: true }]
    : [];
}

export function createModelStore(deps: ModelStoreDeps): ModelStore {
  let list: LanguageList = [];
  const core = createDownloads<ModelInfo, ModelFiles>(deps, {
    async restore() {
      const saved = await deps.settings.load();
      if (!saved) return undefined;
      list = savedLanguages(saved);
      return saved.selected;
    },
    persist: (selected) => deps.settings.save({ selected, languages: list }),
    filesOf: (model, files) => ({ id: model.id, engine: model.engine, files }),
  });
  const { store, initialised, notify } = core;
  async function setList(next: LanguageList) {
    await initialised;
    if (next === list) return;
    list = next;
    notify();
    await deps.settings.save({ selected: store.selectedId(), languages: list });
  }
  return {
    ...store,
    languages: () => list,
    setLanguages: setList,
    // TODO: remove when the screens read the list.
    language: () => defaultLanguage(list) ?? 'detect',
    async setLanguage(code) {
      if (code === 'detect') return setList(list.map((item) => ({ ...item, on: false })));
      const found = list.find((item) => item.code === code);
      const current = list.map((item) => ({ ...item, on: item.code === code }));
      return setList(found ? current : [...current, { code, on: true }]);
    },
  };
}

export function createSpeakerModelStore(deps: SpeakerModelsDeps): ModelDownloads {
  return createDownloads(deps, {
    restore: async () => (await deps.settings.load())?.selected,
    persist: (selected) => deps.settings.save({ selected }),
    filesOf: (model, files) => ({ id: model.id, files }),
  }).store;
}
