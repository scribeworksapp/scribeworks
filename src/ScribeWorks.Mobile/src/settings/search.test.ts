import { describe, expect, it, vi } from 'vitest';
import { allSearchEntries, searchSettings, type IndexedEntry } from './search';

// A small registry: one group with two headed sections, one group with one headed section, one with an unheaded one.
vi.mock('./registry', () => {
  const sections = {
    'when-it-runs': {
      header: 'When it runs',
      search: [
        {
          rowId: 'when.locked',
          title: 'Transcribe while locked',
          keywords: ['screen off', 'charge'],
        },
        { rowId: 'when.charging', title: 'Only on charge', description: 'Waits for the charger' },
      ],
    },
    'upload-storage': {
      header: 'Upload & storage',
      search: [{ rowId: 'upload.mobile', title: 'Use mobile data', description: 'Café uploads' }],
    },
    speakers: { header: 'Speakers', search: [{ rowId: 'speakers.voice', title: 'My voice' }] },
    'recording-start': {
      header: null,
      search: [{ rowId: 'rec.start', title: 'Start from lock screen' }],
    },
  };
  return {
    settingsSections: sections,
    settingsGroups: [
      { id: 'speakers', title: 'Speakers & voice', sections: ['speakers'] },
      { id: 'recording', title: 'Recording', sections: ['recording-start'] },
      {
        id: 'processing',
        title: 'Processing & upload',
        sections: ['when-it-runs', 'upload-storage'],
      },
    ],
  };
});

const everything = new Set([
  'when-it-runs',
  'upload-storage',
  'speakers',
  'recording-start',
] as const);
const entries = allSearchEntries(everything as never);

const titles = (found: IndexedEntry[]) => found.map((e) => e.title);

describe('searchSettings', () => {
  it('SearchMatchesTitleDescriptionAndKeywords', () => {
    expect(titles(searchSettings('mobile', entries))).toEqual(['Use mobile data']);
    expect(titles(searchSettings('charger', entries))).toEqual(['Only on charge']);
    expect(titles(searchSettings('screen off', entries))).toEqual(['Transcribe while locked']);
  });

  it('puts title matches before description and keyword matches', () => {
    // The locked row comes first in the registry but only matches by keyword.
    expect(titles(searchSettings('charge', entries))).toEqual([
      'Only on charge',
      'Transcribe while locked',
    ]);
  });

  it('SearchIgnoresCaseAndAccents', () => {
    expect(titles(searchSettings('CAFE', entries))).toEqual(['Use mobile data']);
    expect(titles(searchSettings('café', entries))).toEqual(['Use mobile data']);
    expect(titles(searchSettings('MY VOICE', entries))).toEqual(['My voice']);
  });

  it('needs every word of the query, and an empty query finds nothing', () => {
    expect(titles(searchSettings('mobile voice', entries))).toEqual([]);
    expect(searchSettings('   ', entries)).toEqual([]);
  });
});

describe('allSearchEntries', () => {
  it('SearchPathAddsTheHeaderOnlyInMultiSectionGroups', () => {
    const path = (title: string) => entries.find((e) => e.title === title)?.path;

    expect(path('Transcribe while locked')).toBe('Processing & upload › When it runs');
    expect(path('Use mobile data')).toBe('Processing & upload › Upload & storage');
    // One section: its header is left out. No header: the group title alone.
    expect(path('My voice')).toBe('Speakers & voice');
    expect(path('Start from lock screen')).toBe('Recording');
  });

  it('SearchSkipsHiddenSections', () => {
    const visible = new Set(['when-it-runs', 'speakers'] as const);

    const found = allSearchEntries(visible as never);

    expect(new Set(found.map((e) => e.section))).toEqual(new Set(['when-it-runs', 'speakers']));
    expect(titles(searchSettings('mobile', found))).toEqual([]);
  });

  it('keeps registry order and each entry knows its group and section', () => {
    expect(entries.map((e) => `${e.group}/${e.section}`)).toEqual([
      'speakers/speakers',
      'recording/recording-start',
      'processing/when-it-runs',
      'processing/when-it-runs',
      'processing/upload-storage',
    ]);
  });
});
