import { createElement, lazy, Suspense } from 'react';
import { harness } from '../harnessState';
import type { Scenario } from '../scenario';

// Stability scenarios of the settings-counts lane. Names start `stab-settings-counts-`.
// Loaded only when a scenario renders: screens.spec.ts imports this file in plain Node, where the app can't load.
const live = () => harness.live ?? '1';
const seeds = () => import('../seeds');
const suspended = (Lazy: React.ComponentType) =>
  function Draw() {
    return createElement(Suspense, { fallback: null }, createElement(Lazy));
  };

// The wizard's longest run is 7 steps (welcome, languages, permissions, upload, AI provider, who can join, done).
const Wizard = lazy(async () => {
  const { WizardFrame } = await import('../../src/setup/WizardFrame');
  const noop = () => undefined;
  return {
    default: () =>
      createElement(WizardFrame, {
        progress: { index: Number(live()) - 1, count: 7 },
        heading: 'Heading',
        primary: { label: 'Continue', onPress: noop },
      }),
  };
});

const SearchResults = lazy(async () => {
  const { SettingsSearchResults } =
    await import('../../src/screens/settings/SettingsSearchResults');
  return { default: () => createElement(SettingsSearchResults, { query: live() }) };
});

// The group is the scenario's `params`: a lazy loader runs once for the page, so it can't set anything for a later drawing.
const Group = lazy(async () => ({
  default: (await import('../../src/screens/settings/GroupScreen')).GroupScreen,
}));
const Vocabulary = lazy(async () => ({
  default: (await import('../../src/screens/settings/VocabularyScreen')).VocabularyScreen,
}));

export const scenarios: Record<string, Scenario> = {
  // ?live=<step number>
  'stab-settings-counts-wizard': {
    Screen: suspended(Wizard),
    seed: async () => (await seeds()).seedSignedIn(),
  },
  // ?live=<search text>
  'stab-settings-counts-search': {
    Screen: suspended(SearchResults),
    seed: async () => (await seeds()).seedSignedIn(),
  },
  // ?live=<n>: every filter count (All, Mine, Server) is n.
  'stab-settings-counts-vocabulary': {
    Screen: suspended(Vocabulary),
    seed: async () => {
      const s = await seeds();
      const { createFakeVocabularyStore } =
        await import('../../src/core/vocabulary/fakeVocabularyStore');
      const n = Number(live());
      const base = await s.seedVocabulary().load();
      return {
        ...(await s.seedSignedIn()),
        vocabularyStore: createFakeVocabularyStore({
          ...base!,
          counts: { all: n, mine: n, server: n },
        }),
      };
    },
    nav: { title: 'Vocabulary', back: true },
  },
  // ?live=<n>: the vocabulary has n words (the Settings row says "n words").
  'stab-settings-counts-vocabulary-row': {
    Screen: suspended(Group),
    params: { group: 'languages' },
    seed: async () => {
      const s = await seeds();
      const { createFakeVocabularyStore } =
        await import('../../src/core/vocabulary/fakeVocabularyStore');
      const n = Number(live());
      const base = await s.seedVocabulary().load();
      return {
        ...(await s.seedSignedIn()),
        vocabularyStore: createFakeVocabularyStore({
          ...base!,
          counts: { all: n, mine: n, server: n },
        }),
      };
    },
    nav: { title: 'Languages & transcription', back: true },
  },
  // ?live=<n>: the number of recordings shared with the person.
  'stab-settings-counts-account': {
    Screen: suspended(Group),
    params: { group: 'account' },
    seed: async () => {
      const { createFakeRecordingsApi } = await import('../../src/core/upload/fakeUpload');
      const api = createFakeRecordingsApi();
      const listShared = api.listShared;
      api.listShared = async (...args) => {
        const page = await listShared(...args);
        return { ...page, counts: { ...page.counts, sharedWithMe: Number(live()) } };
      };
      return { ...(await (await seeds()).seedSettingsProxy()), api };
    },
    nav: { title: 'Account & server', back: true },
  },
  // ?live=<n>: n of the person's webhooks on, n failing, n server webhooks.
  'stab-settings-counts-webhooks': {
    Screen: suspended(Group),
    params: { group: 'connections' },
    seed: async () => {
      const { createFakeWebhooksApi } = await import('../../src/core/webhooks/fakeWebhooksApi');
      const webhooks = createFakeWebhooksApi();
      const n = Number(live());
      webhooks.summaryValue = {
        ...webhooks.summaryValue,
        mineOn: n,
        mineFailing: n,
        serverCount: n,
      };
      return { ...(await (await seeds()).seedSignedIn()), webhooks };
    },
    after: async () => (await seeds()).scrollToIntegrations(),
    nav: { title: 'Connections', back: true },
  },
};
