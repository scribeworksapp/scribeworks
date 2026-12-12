import { modelCatalog } from '../../models/modelCatalog';

// The one sentence about vocabulary hints that P10 (Settings), P11 (Vocabulary) and P13 (Write as) show under their
// controls. Phone hotwords are off until a bpe.vocab file sits beside the Parakeet model and a phone shows they help, so
// the wording only says what is always true: the server clean-up applies the vocabulary.
const serverSentence = 'The server clean-up always applies it.';

const parakeetHint = `Your vocabulary also helps on-device transcription where the model supports it. ${serverSentence}`;

// Whisper takes no hotwords, so it gets only the part that is true for it.
const whisperHint = serverSentence;

// `modelId` is the phone's selected speech model (models/modelCatalog.ts). Transducers take hotwords; the other engines
// don't.
export function vocabularyHint(modelId: string): string {
  const engine = modelCatalog.find((model) => model.info.id === modelId)?.info.engine;
  return engine === 'nemo_transducer' || engine === 'transducer' ? parakeetHint : whisperHint;
}
