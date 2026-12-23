import { describe, expect, it } from 'vitest';
import { createFakeModelStore } from '../transcribe/fakeTranscribe';
import { HEAD_START_MIN_RAM_BYTES, headStartBlock } from './headStartBlock';

const model = (id: string) =>
  createFakeModelStore()
    .catalog()
    .find((m) => m.id === id)!;

describe('headStartBlock', () => {
  it('HeadStartBlock_WhisperIsModel', () => {
    expect(headStartBlock({ model: model('whisper-small'), ramBytes: 12e9 })).toBe('model');
  });

  it('HeadStartBlock_SmallPhoneIsMemory', () => {
    expect(
      headStartBlock({
        model: model('parakeet-tdt-0.6b-int8'),
        ramBytes: HEAD_START_MIN_RAM_BYTES - 1,
      }),
    ).toBe('memory');
  });

  it('HeadStartBlock_UnknownMemoryIsFine', () => {
    for (const id of ['parakeet-tdt-0.6b-int8', 'sense-voice-small', 'gigaspeech2-thai'])
      expect(headStartBlock({ model: model(id), ramBytes: null })).toBeNull();
    expect(
      headStartBlock({ model: model('sense-voice-small'), ramBytes: HEAD_START_MIN_RAM_BYTES }),
    ).toBeNull();
  });
});
