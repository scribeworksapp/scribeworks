import { describe, expect, it } from 'vitest';
import { createModelStore, type ModelSettings } from '../../models/createModelStore';
import { modelCatalog } from '../../models/modelCatalog';
import type { ModelStore } from './ModelStore';
import { createFakeModelStore } from './fakeTranscribe';

function realStore(): ModelStore {
  let saved: ModelSettings | null = null;
  return createModelStore({
    catalog: modelCatalog,
    root: '/models',
    files: {
      exists: async () => false,
      remove: async () => undefined,
      move: async () => undefined,
      ensureDirectory: async () => undefined,
      sha256: async () => '',
    },
    downloads: { download: async () => undefined },
    settings: {
      load: async () => saved,
      save: async (next) => {
        saved = next;
      },
    },
  });
}

// The same behaviour from the real store and the fake one.
describe.each([
  ['real store', realStore],
  ['fake store', createFakeModelStore],
])('%s language list', (_name, make) => {
  it('starts empty, and says detect', () => {
    const store = make();
    expect(store.languages()).toEqual([]);
    expect(store.language()).toBe('detect');
  });

  it('returns the same array until it changes, and tells subscribers', async () => {
    const store = make();
    // The real store restores its settings first, and says so once.
    await store.setLanguages(store.languages());
    let calls = 0;
    store.subscribe(() => calls++);
    const next = [
      { code: 'th', on: false },
      { code: 'en', on: true },
    ];
    await store.setLanguages(next);
    expect(store.languages()).toBe(next);
    expect(store.languages()).toBe(store.languages());
    expect(store.language()).toBe('en');
    expect(calls).toBe(1);
    await store.setLanguages(next);
    expect(calls).toBe(1);
  });

  it('keeps the list in order when a single language is set', async () => {
    const store = make();
    await store.setLanguages([
      { code: 'th', on: true },
      { code: 'en', on: true },
    ]);
    await store.setLanguage('en');
    expect(store.languages()).toEqual([
      { code: 'th', on: false },
      { code: 'en', on: true },
    ]);
    await store.setLanguage('fr');
    expect(store.language()).toBe('fr');
    await store.setLanguage('detect');
    expect(store.language()).toBe('detect');
    expect(store.languages().map((item) => item.code)).toEqual(['th', 'en', 'fr']);
  });

  it('lists the four models', () => {
    expect(
      make()
        .catalog()
        .map((m) => m.id),
    ).toEqual(modelCatalog.map((m) => m.info.id));
  });
});
