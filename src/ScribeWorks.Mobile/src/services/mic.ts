import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { File } from 'expo-file-system';
import type { LanguageSpan } from '../core/languages/spans';
import type { Pipeline } from '../core/pipeline/Pipeline';
import type { MicPermissionPort, MicSource } from '../core/recorder/MicSource';
import type { RecordingsRepo } from '../core/recordings/RecordingsRepo';
import type { ModelStore } from '../core/transcribe/ModelStore';
import { recordingSpans } from '../core/transcribe/modelLanguages';
import { lockCardNative } from '../../modules/lock-card';
import { createNativeMicSource } from '../sources/mic/nativeMicSource';

const toPermission = (r: { granted: boolean; canAskAgain: boolean }) => ({
  granted: r.granted,
  canAskAgain: r.canAskAgain,
});

export const micPermission: MicPermissionPort = {
  get: async () => toPermission(await getRecordingPermissionsAsync()),
  request: async () => toPermission(await requestRecordingPermissionsAsync()),
};

// The spans a recording made now is saved with. The same array until the list or the selected model changes.
function defaultSpansOf(models: ModelStore): () => readonly LanguageSpan[] {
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

export function createMic(repo: RecordingsRepo, pipeline: Pipeline, models: ModelStore): MicSource {
  return createNativeMicSource(lockCardNative(), {
    defaultSpans: defaultSpansOf(models),
    repo,
    pipeline,
    micPermission,
    fileExists: async (uri) => new File(uri).exists,
  });
}
