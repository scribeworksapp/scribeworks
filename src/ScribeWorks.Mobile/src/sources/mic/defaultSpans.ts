import type { LanguageSpan } from '../../core/languages/spans';
import type { ModelStore } from '../../core/transcribe/ModelStore';
import { recordingSpans } from '../../core/transcribe/modelLanguages';

// The spans a recording made now is saved with. The same array until the list or the selected model changes.
export function defaultSpansOf(models: ModelStore): () => readonly LanguageSpan[] {
  let list: ReturnType<ModelStore['languages']> | null = null;
  let modelId = '';
  let spans: readonly LanguageSpan[] = [];
  return () => {
    const nextList = models.languages();
    const nextId = models.selectedId();
    if (list !== nextList || modelId !== nextId) {
      const model = models.catalog().find((entry) => entry.id === nextId);
      list = nextList;
      modelId = nextId;
      spans = model ? recordingSpans(nextList, model) : [];
    }
    return spans;
  };
}
