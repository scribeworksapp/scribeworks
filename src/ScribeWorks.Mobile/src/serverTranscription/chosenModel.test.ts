import { describe, expect, it } from 'vitest';
import { fakeOptions } from '../core/transcription/fakeTranscriptionApi';
import type { SpeechModelOption } from '../core/transcription/TranscriptionApi';
import { chosenModel } from './chosenModel';

const local = fakeOptions.models[0];
const other: SpeechModelOption = { ...local, ref: 'local/other' };
const cloud: SpeechModelOption = { ...fakeOptions.models[1], needsConsent: false };
const withdrawn = 'local/withdrawn';

const choose = (models: SpeechModelOption[], defaultRef: string | null, picked: string | null) =>
  chosenModel({ ...fakeOptions, models, defaultRef }, picked)?.ref ?? null;

describe('chosenModel', () => {
  it('a withdrawn server model is replaced by another server model, not by a cloud default', () => {
    expect(choose([cloud, local, other], cloud.ref, withdrawn)).toBe(local.ref);
    expect(choose([cloud, local, other], other.ref, withdrawn)).toBe(other.ref);
  });

  it('a withdrawn server model with only cloud models left gives nothing, so the phone transcribes', () => {
    expect(choose([cloud], cloud.ref, withdrawn)).toBeNull();
  });

  it('someone who picked nothing, or a cloud model, gets the default', () => {
    expect(choose([local, cloud], cloud.ref, null)).toBe(cloud.ref);
    expect(choose([local, cloud], cloud.ref, 'cloud/gone/model')).toBe(cloud.ref);
  });

  it('a cloud default that was not agreed to is passed over', () => {
    expect(choose([{ ...cloud, needsConsent: true }, local], cloud.ref, null)).toBe(local.ref);
  });
});
