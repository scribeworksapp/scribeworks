import { languages } from '../core/languages/languages';
import { knows } from '../core/transcribe/modelLanguages';
import { defaultModelId, whisperLanguages } from '../models/modelCatalog';
import type { ModelInfo } from '../core/transcribe/ModelStore';

// D17: Whisper small is always the "Best fit" (today's default), whatever language is picked.
export const bestModelId = defaultModelId;

export const isBestFit = (model: ModelInfo): boolean => model.id === bestModelId;

export function languageName(code: string): string {
  return whisperLanguages.find((l) => l.code === code)?.name ?? code;
}

// What a model covers for the language picked, and whether that language rules it out.
export function modelCoverage(
  model: ModelInfo,
  language: string,
): { covers: string; disabled: boolean } {
  const knowsAll = languages.every((entry) => knows(model, entry.code));
  const disabled = language !== 'detect' && !knows(model, language);
  if (!knowsAll) return { covers: 'English only · faster', disabled };
  return {
    covers: language === 'detect' ? 'Covers many languages' : `Covers ${languageName(language)}`,
    disabled,
  };
}

// The phone's language as a Whisper language code, or null when Whisper has no such language.
export function phoneLanguage(locale: string): string | null {
  const code = locale.split(/[-_]/)[0].toLowerCase();
  return code !== 'detect' && whisperLanguages.some((l) => l.code === code) ? code : null;
}
