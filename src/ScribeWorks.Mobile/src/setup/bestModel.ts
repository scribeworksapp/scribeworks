import { languageName as nameOf, languages } from '../core/languages/languages';
import { defaultLanguage, onCodes, type LanguageList } from '../core/languages/list';
import { knows } from '../core/transcribe/modelLanguages';
import { defaultModelId, whisperLanguages } from '../models/modelCatalog';
import type { ModelInfo } from '../core/transcribe/ModelStore';

// TODO: remove with the screens' last use; they read rankModels and suggestion instead.
export const bestModelId = defaultModelId;

// TODO: remove with the screens' last use; they read rankModels instead.
export const isBestFit = (model: ModelInfo): boolean => model.id === bestModelId;

export function languageName(code: string): string {
  return whisperLanguages.find((l) => l.code === code)?.name ?? code;
}

// TODO: remove with the screens' last use; they read rankModels instead.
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

export interface ModelChoice {
  model: ModelInfo;
  badge: 'best' | 'suggested' | null;
  // The language a suggestion is for ("Suggested for Thai"), else null.
  suggestedFor: string | null;
  covers: string;
  warning: string | null;
  disabled: boolean;
}

const SENSE_VOICE_DEFAULTS = ['zh', 'yue', 'ja', 'ko'];

const joinNames = (codes: readonly string[]): string => {
  const names = codes.map(nameOf);
  return names.length <= 1
    ? (names[0] ?? '')
    : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
};

// The first two names, then "and N more".
function namedFirstTwo(codes: readonly string[]): string {
  if (codes.length <= 2) return joinNames(codes);
  return `${codes.slice(0, 2).map(nameOf).join(', ')} and ${codes.length - 2} more`;
}

function coversText(model: ModelInfo, on: readonly string[]): string {
  const single = model.languages.length === 1;
  if (on.length === 0)
    return single ? `${nameOf(model.languages[0])} only` : 'Covers many languages';
  const known = on.filter((code) => knows(model, code));
  const missing = on.filter((code) => !knows(model, code));
  if (!knows(model, on[0])) return `Doesn't know ${nameOf(on[0])}`;
  if (single) return `${nameOf(model.languages[0])} only`;
  const faster = model.engine === 'nemo_transducer' ? ' · faster' : '';
  if (missing.length > 0)
    return `Knows ${namedFirstTwo(known)}, not ${namedFirstTwo(missing)}${faster}`;
  if (on.length === 1) return `Knows ${nameOf(on[0])} and many more${faster}`;
  return `Knows ${namedFirstTwo(known)}${faster}`;
}

// Whisper small is best; the Thai model is best when Thai is the only language on (D12).
const isThaiModel = (model: ModelInfo): boolean =>
  model.engine === 'transducer' && model.languages.length === 1 && model.languages[0] === 'th';

function choiceFor(model: ModelInfo, list: LanguageList): ModelChoice {
  const on = onCodes(list);
  const main = defaultLanguage(list);
  const disabled = main !== null && !knows(model, main);
  const onlyThai = on.length === 1 && on[0] === 'th';
  const knowsEveryOne = on.length > 0 && on.every((code) => knows(model, code));
  let badge: ModelChoice['badge'] = null;
  let suggestedFor: string | null = null;
  let warning: string | null = null;
  if (disabled) {
    // nothing
  } else if (onlyThai ? isThaiModel(model) : model.engine === 'whisper') {
    badge = 'best';
  } else if (isThaiModel(model) && main === 'th' && on.length > 1) {
    badge = 'suggested';
    suggestedFor = nameOf('th');
    warning = `${nameOf(on[1])} words may come out wrong`;
  } else if (model.engine === 'nemo_transducer' && knowsEveryOne) {
    badge = 'suggested';
  } else if (
    model.engine === 'sense_voice' &&
    main !== null &&
    SENSE_VOICE_DEFAULTS.includes(main) &&
    knowsEveryOne
  ) {
    badge = 'suggested';
    suggestedFor = nameOf(main);
  }
  return { model, badge, suggestedFor, covers: coversText(model, on), warning, disabled };
}

// Best first, then suggested, then the rest in catalog order, disabled last.
export function rankModels(catalog: readonly ModelInfo[], list: LanguageList): ModelChoice[] {
  const rank = (choice: ModelChoice): number =>
    choice.disabled ? 3 : choice.badge === 'best' ? 0 : choice.badge === 'suggested' ? 1 : 2;
  return catalog
    .map((model) => choiceFor(model, list))
    .map((choice, index) => ({ choice, index }))
    .sort((a, b) => rank(a.choice) - rank(b.choice) || a.index - b.index)
    .map(({ choice }) => choice);
}

// A suggested or best model that isn't the selected one, other than the general model (Whisper): the Thai model, Parakeet
// or SenseVoice. Nothing for an empty list.
export function suggestion(
  catalog: readonly ModelInfo[],
  list: LanguageList,
  selectedId: string,
): ModelChoice | null {
  if (onCodes(list).length === 0) return null;
  return (
    rankModels(catalog, list).find(
      (choice) =>
        choice.badge !== null &&
        !choice.disabled &&
        choice.model.engine !== 'whisper' &&
        choice.model.id !== selectedId,
    ) ?? null
  );
}

// The default language's name when the model doesn't know it, else null.
export function missingDefault(model: ModelInfo, list: LanguageList): string | null {
  const main = defaultLanguage(list);
  return main !== null && !knows(model, main) ? nameOf(main) : null;
}
