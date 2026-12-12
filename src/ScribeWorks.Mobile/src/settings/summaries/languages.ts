import { useSyncExternalStore } from 'react';
import type { ModelInfo, ModelStatus } from '../../core/transcribe/ModelStore';
import { languageName } from '../../setup/bestModel';
import { useServices } from '../../services/ServicesProvider';
import type { GroupSummary } from '../registry';

// The group's line: the language and the model ("English · Whisper small"). Red when there is no model to transcribe with.
export function languagesSummary(
  language: string,
  model: Pick<ModelInfo, 'name' | 'languages'>,
  status: ModelStatus,
): GroupSummary {
  if (status === 'failed') return { text: 'Model download failed', needsAction: true };
  if (status === 'missing') return { text: 'No speech model yet', needsAction: true };
  const spoken = model.languages === 'en' ? 'English' : languageName(language);
  if (status === 'downloading')
    return { text: `${spoken} · Downloading ${model.name}`, needsAction: false };
  return { text: `${spoken} · ${model.name}`, needsAction: false };
}

export function useLanguagesSummary(): GroupSummary {
  const { models } = useServices();
  const key = useSyncExternalStore(models.subscribe, () => {
    const id = models.selectedId();
    return `${id}|${models.language()}|${models.state(id).status}`;
  });
  const [id, language, status] = key.split('|');
  const catalog = models.catalog();
  const model = catalog.find((m) => m.id === id) ?? catalog[0];
  return languagesSummary(language, model, status as ModelStatus);
}
