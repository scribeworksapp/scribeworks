import type { LanguageList } from '../languages/list';
import { onCodes } from '../languages/list';
import type { LanguageSpan } from '../languages/spans';
import type { ModelInfo } from './ModelStore';

// Whether the model can transcribe `code`. Whisper knows every language of the table; it hears Cantonese as Chinese
// (D15).
export const knows = (model: ModelInfo, code: string): boolean => model.languages.includes(code);

// The languages a recording made now with `model` is saved with: the list's languages that are on, or, for a model
// that knows one language, that language (D17).
export function recordingSpans(list: LanguageList, model: ModelInfo): LanguageSpan[] {
  if (model.languages.length === 1) return [{ fromMs: 0, codes: [model.languages[0]] }];
  return [{ fromMs: 0, codes: onCodes(list) }];
}
