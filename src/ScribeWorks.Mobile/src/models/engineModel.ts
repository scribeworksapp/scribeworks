import { allModels } from './cloudCatalog';

const enginePrefixes = ['sherpa-onnx:', 'openrouter:'];

// The model a recording's `engine` names. It is stored as 'sherpa-onnx:<model id>' or 'openrouter:<model id>'; a bare model id counts as well.
export function engineModelId(engine: string | null | undefined): string | null {
  if (!engine) return null;
  const prefix = enginePrefixes.find((candidate) => engine.startsWith(candidate));
  return prefix ? engine.slice(prefix.length) : engine;
}

// The name people know the model by ("Whisper small"); a model the app no longer lists shows its id.
export function engineModelName(engine: string | null | undefined): string {
  const id = engineModelId(engine);
  return allModels.find((entry) => entry.info.id === id)?.info.name ?? id ?? '';
}
