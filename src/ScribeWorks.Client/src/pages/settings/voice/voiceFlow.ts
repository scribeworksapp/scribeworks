// The steps of the Voice profile page, as a pure reducer. Create, Make it again and Review and sign again all open
// consent first, and a finished consent opens the passage (every make is signed, never reused).
export type VoiceFlowName = 'consent' | 'read' | 'test' | 'delete';

export type VoiceFlowState = {
  flow: VoiceFlowName | null;
  consentId: string | null;
  notice: 'deleted' | null;
};

export type VoiceFlowAction =
  | { type: 'create' }
  | { type: 'remake' }
  | { type: 'reconsent' }
  | { type: 'agreed'; consentId: string }
  | { type: 'readDone' }
  | { type: 'test' }
  | { type: 'delete' }
  | { type: 'deleteDone' }
  | { type: 'close' };

export const initialVoiceFlow: VoiceFlowState = { flow: null, consentId: null, notice: null };

export function voiceFlowReducer(state: VoiceFlowState, action: VoiceFlowAction): VoiceFlowState {
  switch (action.type) {
    case 'create':
    case 'remake':
    case 'reconsent':
      return { flow: 'consent', consentId: null, notice: null };
    case 'agreed':
      return { flow: 'read', consentId: action.consentId, notice: null };
    case 'readDone':
      return { flow: 'test', consentId: null, notice: null };
    case 'test':
      return { flow: 'test', consentId: null, notice: null };
    case 'delete':
      return { flow: 'delete', consentId: null, notice: null };
    case 'deleteDone':
      return { flow: null, consentId: null, notice: 'deleted' };
    case 'close':
      return { ...state, flow: null, consentId: null };
  }
}
