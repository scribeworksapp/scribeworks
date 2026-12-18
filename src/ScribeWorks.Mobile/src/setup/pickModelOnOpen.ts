import type { LanguageList } from '../core/languages/list';
import { isCloudEngine, type ModelInfo, type ModelStatus } from '../core/transcribe/ModelStore';
import { defaultModelId } from '../models/modelCatalog';
import { missingDefault, rankModels } from './bestModel';

// The model the speech model step picks by itself when it opens, or null to leave the selection alone. Only a phone
// that hasn't been through the step, whose selected model isn't downloaded, and that still has the app's default model
// (or one the default language rules out) gets a pick: the first model that fits. A choice the person made stays.
export function pickModelOnOpen(input: {
  hasOutcome: boolean;
  catalog: readonly ModelInfo[];
  list: LanguageList;
  selected: ModelInfo;
  status: ModelStatus;
}): string | null {
  const { hasOutcome, catalog, list, selected, status } = input;
  if (hasOutcome || status !== 'missing') return null;
  if (selected.id !== defaultModelId && missingDefault(selected, list) === null) return null;
  const fit = rankModels(catalog, list).find(
    (choice) => !choice.disabled && !isCloudEngine(choice.model.engine),
  );
  return fit && fit.model.id !== selected.id ? fit.model.id : null;
}
