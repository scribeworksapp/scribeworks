import { isCloudEngine } from '../../../../core/transcribe/ModelStore';
import { missingDefault, rankModels, suggestion } from '../../../../setup/bestModel';
import { useModelStore } from '../modelControls';

// What the speech model screens draw: K1's ranking for the language list, the selected model, the suggestion row and
// the default language the selected model doesn't know. Redrawn whenever the model store changes.
export function useModelChoices() {
  const models = useModelStore();
  const catalog = models.catalog();
  const list = models.languages();
  const selectedId = models.selectedId();
  const selected = catalog.find((m) => m.id === selectedId) ?? catalog[0];
  const choices = rankModels(catalog, list);
  return {
    models,
    selected,
    choices,
    suggested: suggestion(catalog, list, selected.id),
    missing: missingDefault(selected, list),
    // The model "Use ..." offers: the first one that knows the default language.
    firstFit:
      choices.find((choice) => !choice.disabled && !isCloudEngine(choice.model.engine))?.model ??
      null,
  };
}
