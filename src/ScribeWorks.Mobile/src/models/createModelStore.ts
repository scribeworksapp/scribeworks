import type { ModelFiles, ModelInfo, ModelState, ModelStore } from '../core/transcribe/ModelStore';
import type { CatalogModel } from './modelCatalog';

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
  language: string;
}

export interface SettingsPort {
  load(): Promise<ModelSettings | null>;
  save(settings: ModelSettings): Promise<void>;
}

export interface ModelStoreDeps {
  catalog: CatalogModel[];
  root: string;
  files: ModelFilesPort;
  downloads: DownloadPort;
  settings: SettingsPort;
}

const partPath = (path: string) => `${path}.part`;

export function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError';
}

export function createModelStore(deps: ModelStoreDeps): ModelStore {
  const { catalog, root, files, downloads, settings } = deps;
  const infos: ModelInfo[] = catalog.map((m) => m.info);
  const states = new Map<string, ModelState>();
  const jobs = new Map<string, Promise<ModelFiles>>();
  const stops = new Map<string, AbortController>();
  const listeners = new Set<() => void>();
  let selected = catalog[0].info.id;
  let language = 'detect';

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
  const modelFiles = (model: CatalogModel): ModelFiles => ({
    id: model.info.id,
    files: Object.fromEntries(
      model.files.map((f) => [f.role, `${folder(model.info.id)}/${f.name}`]),
    ),
  });

  // Restores the settings and finds the models already on the phone.
  const initialised = (async () => {
    const saved = await settings.load();
    if (saved) {
      if (catalog.some((m) => m.info.id === saved.selected)) selected = saved.selected;
      language = saved.language;
    }
    for (const model of catalog) {
      const path = (name: string) => `${folder(model.info.id)}/${name}`;
      let present = true;
      for (const file of model.files) present &&= await files.exists(path(file.name));
      if (present) states.set(model.info.id, { status: 'ready', progress: 1 });
    }
    notify();
  })();

  const persist = () => settings.save({ selected, language });

  async function verified(path: string, sha256: string) {
    return (await files.sha256(path)) === sha256;
  }

  async function fetchModel(
    model: CatalogModel,
    onProgress: (fraction: number) => void,
    signal: AbortSignal,
  ): Promise<ModelFiles> {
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

  return {
    catalog: () => infos,
    selectedId: () => selected,
    async select(id) {
      await initialised;
      find(id);
      selected = id;
      notify();
      await persist();
    },
    language: () => language,
    async setLanguage(next) {
      await initialised;
      language = next;
      notify();
      await persist();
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
}
