import { describe, expect, it } from 'vitest';
import type { LanguageList } from '../core/languages/list';
import { modelCatalog } from '../models/modelCatalog';
import { pickModelOnOpen } from './pickModelOnOpen';

const catalog = modelCatalog.map((m) => m.info);
const byId = (id: string) => catalog.find((m) => m.id === id)!;
const list = (...codes: string[]): LanguageList => codes.map((code) => ({ code, on: true }));
const pick = (over: Partial<Parameters<typeof pickModelOnOpen>[0]>) =>
  pickModelOnOpen({
    hasOutcome: false,
    catalog,
    list: list('th'),
    selected: byId('whisper-small'),
    status: 'missing',
    ...over,
  });

describe('pickModelOnOpen', () => {
  it('a fresh phone with only Thai picks the Thai model', () => {
    expect(pick({})).toBe('gigaspeech2-thai');
  });

  it('a fresh phone with Thai and English stays on Whisper', () => {
    expect(pick({ list: list('th', 'en') })).toBeNull();
  });

  it('Whisper downloaded and only Thai on: stays', () => {
    expect(pick({ status: 'ready' })).toBeNull();
  });

  it('a choice made, the wizard closed, the step reopened: stays', () => {
    expect(pick({ selected: byId('parakeet-tdt-0.6b-int8'), list: list('en') })).toBeNull();
    expect(pick({ selected: byId('gigaspeech2-thai'), list: list('th', 'en') })).toBeNull();
  });

  it('a step with an outcome stays', () => {
    expect(pick({ hasOutcome: true })).toBeNull();
  });

  it('a selected model that is missing and disabled: picks the first that fits', () => {
    expect(pick({ selected: byId('parakeet-tdt-0.6b-int8') })).toBe('gigaspeech2-thai');
  });
});
