import { useSyncExternalStore } from 'react';
import type { ModelInfo, ModelStatus } from '../../core/transcribe/ModelStore';
import { languageName } from '../../core/languages/languages';
import { onCodes, type LanguageList } from '../../core/languages/list';
import { missingDefault } from '../../setup/bestModel';
import { useServices } from '../../services/ServicesProvider';
import type { GroupSummary } from '../registry';

// The group's line: the languages on and the model ("English, Thai · Whisper small"). Red when there is no model to
// transcribe with, or when the model doesn't know the default language.
export function languagesSummary(
  list: LanguageList,
  model: ModelInfo,
  status: ModelStatus,
): GroupSummary {
  if (status === 'failed') return { text: 'Model download failed', needsAction: true };
  if (status === 'missing') return { text: 'No speech model yet', needsAction: true };
  const missing = missingDefault(model, list);
  if (missing) return { text: `Model doesn't know ${missing}`, needsAction: true };
  const names = onCodes(list).map(languageName);
  const spoken =
    names.length === 0
      ? 'Any language'
      : names.length <= 2
        ? names.join(', ')
        : `${names.slice(0, 2).join(', ')} +${names.length - 2}`;
  if (status === 'downloading')
    return { text: `${spoken} · Downloading ${model.name}`, needsAction: false };
  return { text: `${spoken} · ${model.name}`, needsAction: false };
}

export function useLanguagesSummary(): GroupSummary {
  const { models } = useServices();
  // The list is the same array object until it changes, so it can sit in the snapshot's identity.
  const key = useSyncExternalStore(models.subscribe, () => {
    const id = models.selectedId();
    return `${id}|${models.state(id).status}|${onCodes(models.languages()).join(',')}`;
  });
  const [id, status] = key.split('|');
  const catalog = models.catalog();
  const model = catalog.find((m) => m.id === id) ?? catalog[0];
  return languagesSummary(models.languages(), model, status as ModelStatus);
}
