import { describe, expect, it } from 'vitest';
import { engineModelId, engineModelName } from './engineModel';

describe('engineModel', () => {
  it.each([
    ['sherpa-onnx:whisper-small', 'whisper-small', 'Whisper small'],
    ['whisper-small', 'whisper-small', 'Whisper small'],
    ['sherpa-onnx:gigaspeech2-thai', 'gigaspeech2-thai', 'GigaSpeech 2 Thai'],
    ['sherpa-onnx:gone', 'gone', 'gone'],
    [undefined, null, ''],
    [null, null, ''],
  ])('%s is the model %s, named %s', (engine, id, name) => {
    expect(engineModelId(engine)).toBe(id);
    expect(engineModelName(engine)).toBe(name);
  });
});
