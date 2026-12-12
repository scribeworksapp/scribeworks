import { modelCatalog } from './modelCatalog';

const enginePrefix = 'sherpa-onnx:';

// The model a recording's `engine` names. It is stored as 'sherpa-onnx:<model id>'; a bare model id counts as well.
export function engineModelId(engine: string | null | undefined): string | null {
  if (!engine) return null;
  return engine.startsWith(enginePrefix) ? engine.slice(enginePrefix.length) : engine;
}

// The name people know the model by ("Whisper small"); a model the app no longer lists shows its id.
export function engineModelName(engine: string | null | undefined): string {
  const id = engineModelId(engine);
  return modelCatalog.find((entry) => entry.info.id === id)?.info.name ?? id ?? '';
}
