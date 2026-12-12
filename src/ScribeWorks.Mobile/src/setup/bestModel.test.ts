import { describe, expect, it } from 'vitest';
import { modelCatalog } from '../models/modelCatalog';
import type { LanguageList } from '../core/languages/list';
import {
  bestModelId,
  isBestFit,
  missingDefault,
  modelCoverage,
  phoneLanguage,
  rankModels,
  suggestion,
} from './bestModel';

const catalog = modelCatalog.map((m) => m.info);
const byId = (id: string) => catalog.find((m) => m.id === id)!;
const whisper = byId('whisper-small');
const parakeet = byId('parakeet-tdt-0.6b-int8');
const thai = byId('gigaspeech2-thai');
const senseVoice = byId('sense-voice-small');
const list = (...codes: string[]): LanguageList => codes.map((code) => ({ code, on: true }));
const rows = (l: LanguageList) =>
  rankModels(catalog, l).map((c) => [c.model.id, c.badge, c.covers, c.warning, c.disabled]);

describe('bestModel', () => {
  it('marks Whisper small as the best fit', () => {
    expect(bestModelId).toBe('whisper-small');
    expect(isBestFit(whisper)).toBe(true);
    expect(isBestFit(parakeet)).toBe(false);
  });

  it('greys Parakeet for a language other than English or Detect', () => {
    expect(modelCoverage(parakeet, 'th')).toEqual({
      covers: 'English only · faster',
      disabled: true,
    });
    expect(modelCoverage(parakeet, 'en').disabled).toBe(false);
    expect(modelCoverage(parakeet, 'detect').disabled).toBe(false);
  });

  it('says what Whisper covers', () => {
    expect(modelCoverage(whisper, 'th').covers).toBe('Covers Thai');
    expect(modelCoverage(whisper, 'detect').covers).toBe('Covers many languages');
  });

  it('maps the phone locale to a Whisper language', () => {
    expect(phoneLanguage('th-TH')).toBe('th');
    expect(phoneLanguage('en_US')).toBe('en');
    expect(phoneLanguage('sv-SE')).toBeNull();
  });

  describe('rankModels', () => {
    it('suggests the Thai model for Thai then English, with a warning', () => {
      expect(rows(list('th', 'en'))).toEqual([
        ['whisper-small', 'best', 'Knows Thai and English', null, false],
        ['gigaspeech2-thai', 'suggested', 'Thai only', 'English words may come out wrong', false],
        ['sense-voice-small', null, "Doesn't know Thai", null, true],
        ['parakeet-tdt-0.6b-int8', null, "Doesn't know Thai", null, true],
      ]);
      expect(rankModels(catalog, list('th', 'en'))[1].suggestedFor).toBe('Thai');
    });

    it('makes the Thai model best when only Thai is on, and Whisper is not', () => {
      const ranked = rankModels(catalog, list('th'));
      expect(ranked.map((c) => [c.model.id, c.badge, c.covers])).toEqual([
        ['gigaspeech2-thai', 'best', 'Thai only'],
        ['whisper-small', null, 'Knows Thai and many more'],
        ['sense-voice-small', null, "Doesn't know Thai"],
        ['parakeet-tdt-0.6b-int8', null, "Doesn't know Thai"],
      ]);
    });

    it('greys the Thai model when English comes first', () => {
      expect(rows(list('en', 'th'))).toEqual([
        ['whisper-small', 'best', 'Knows English and Thai', null, false],
        ['sense-voice-small', null, 'Knows English, not Thai', null, false],
        ['parakeet-tdt-0.6b-int8', null, 'Knows English, not Thai · faster', null, false],
        ['gigaspeech2-thai', null, "Doesn't know English", null, true],
      ]);
    });

    it('suggests Parakeet for English and German', () => {
      expect(rows(list('en', 'de'))).toEqual([
        ['whisper-small', 'best', 'Knows English and German', null, false],
        ['parakeet-tdt-0.6b-int8', 'suggested', 'Knows English and German · faster', null, false],
        ['sense-voice-small', null, 'Knows English, not German', null, false],
        ['gigaspeech2-thai', null, "Doesn't know English", null, true],
      ]);
      expect(rankModels(catalog, list('en', 'de'))[1].suggestedFor).toBeNull();
    });

    it('suggests SenseVoice for Japanese then English', () => {
      const ranked = rankModels(catalog, list('ja', 'en'));
      expect(ranked.map((c) => [c.model.id, c.badge, c.disabled])).toEqual([
        ['whisper-small', 'best', false],
        ['sense-voice-small', 'suggested', false],
        ['gigaspeech2-thai', null, true],
        ['parakeet-tdt-0.6b-int8', null, true],
      ]);
    });

    it('suggests SenseVoice for Cantonese, which only Whisper hears as Chinese', () => {
      const ranked = rankModels(catalog, list('yue'));
      expect(ranked[0].model.id).toBe('whisper-small');
      expect(ranked[1]).toMatchObject({
        model: senseVoice,
        badge: 'suggested',
        suggestedFor: 'Cantonese',
      });
    });

    it('names the first two of three languages and counts the rest', () => {
      const covers = rankModels(catalog, list('en', 'th', 'de'))[0].covers;
      expect(covers).toBe('Knows English, Thai and 1 more');
      expect(rankModels(catalog, list('en', 'th', 'de', 'fr'))[0].covers).toBe(
        'Knows English, Thai and 2 more',
      );
    });

    it('suggests nothing for an empty list', () => {
      const ranked = rankModels(catalog, []);
      expect(ranked.map((c) => [c.model.id, c.badge, c.covers, c.disabled])).toEqual([
        ['whisper-small', 'best', 'Covers many languages', false],
        ['gigaspeech2-thai', null, 'Thai only', false],
        ['sense-voice-small', null, 'Covers many languages', false],
        ['parakeet-tdt-0.6b-int8', null, 'Covers many languages', false],
      ]);
      expect(suggestion(catalog, [], 'parakeet-tdt-0.6b-int8')).toBeNull();
    });

    it('leaves only Whisper for Hindi', () => {
      const ranked = rankModels(catalog, list('hi'));
      expect(ranked[0]).toMatchObject({ model: whisper, badge: 'best', disabled: false });
      expect(ranked.slice(1).every((c) => c.disabled && c.badge === null)).toBe(true);
    });
  });

  describe('suggestion', () => {
    it('never returns the selected model', () => {
      for (const l of [
        list('th', 'en'),
        list('th'),
        list('en', 'de'),
        list('ja', 'en'),
        list('hi'),
      ]) {
        for (const model of catalog) {
          expect(suggestion(catalog, l, model.id)?.model.id).not.toBe(model.id);
        }
      }
    });

    it('offers the Thai model while Whisper is selected, then nothing', () => {
      expect(suggestion(catalog, list('th', 'en'), 'whisper-small')?.model.id).toBe(
        'gigaspeech2-thai',
      );
      expect(suggestion(catalog, list('th', 'en'), 'gigaspeech2-thai')).toBeNull();
    });

    it('never offers Whisper small', () => {
      expect(suggestion(catalog, list('en', 'de', 'th'), 'parakeet-tdt-0.6b-int8')).toBeNull();
    });

    it('offers the Thai model when only Thai is on, not Whisper', () => {
      expect(suggestion(catalog, list('th'), 'whisper-small')?.model.id).toBe('gigaspeech2-thai');
      expect(suggestion(catalog, list('th'), 'gigaspeech2-thai')).toBeNull();
    });
  });

  describe('missingDefault', () => {
    it('names the default language the model does not know', () => {
      expect(missingDefault(thai, list('en', 'th'))).toBe('English');
      expect(missingDefault(whisper, list('en', 'th'))).toBeNull();
      expect(missingDefault(thai, [])).toBeNull();
      expect(
        missingDefault(thai, [
          { code: 'en', on: false },
          { code: 'th', on: true },
        ]),
      ).toBeNull();
    });
  });
});
