import { describe, expect, it } from 'vitest';
import { initialVoiceFlow, voiceFlowReducer, type VoiceFlowState } from './voiceFlow';

describe('voiceFlow', () => {
  it('create, remake and reconsent open consent', () => {
    for (const type of ['create', 'remake', 'reconsent'] as const) {
      expect(voiceFlowReducer(initialVoiceFlow, { type })).toEqual({
        flow: 'consent',
        consentId: null,
        notice: null,
      });
    }
  });

  it('agreed opens read with the consent id', () => {
    const consent = voiceFlowReducer(initialVoiceFlow, { type: 'create' });
    expect(voiceFlowReducer(consent, { type: 'agreed', consentId: 'c-1' })).toEqual({
      flow: 'read',
      consentId: 'c-1',
      notice: null,
    });
  });

  it('read done opens test', () => {
    const read: VoiceFlowState = { flow: 'read', consentId: 'c-1', notice: null };
    expect(voiceFlowReducer(read, { type: 'readDone' }).flow).toBe('test');
  });

  it('test and delete open from the page', () => {
    expect(voiceFlowReducer(initialVoiceFlow, { type: 'test' }).flow).toBe('test');
    expect(voiceFlowReducer(initialVoiceFlow, { type: 'delete' }).flow).toBe('delete');
  });

  it('delete done closes with the deleted notice', () => {
    const deleting = voiceFlowReducer(initialVoiceFlow, { type: 'delete' });
    expect(voiceFlowReducer(deleting, { type: 'deleteDone' })).toEqual({
      flow: null,
      consentId: null,
      notice: 'deleted',
    });
  });

  it('close from any flow returns to null', () => {
    const states: VoiceFlowState[] = [
      { flow: 'consent', consentId: null, notice: null },
      { flow: 'read', consentId: 'c-1', notice: null },
      { flow: 'test', consentId: null, notice: null },
      { flow: 'delete', consentId: null, notice: null },
    ];
    for (const state of states) {
      expect(voiceFlowReducer(state, { type: 'close' })).toEqual(initialVoiceFlow);
    }
  });
});
