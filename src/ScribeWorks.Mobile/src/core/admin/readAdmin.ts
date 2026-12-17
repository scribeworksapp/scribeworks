import { known } from '../compat/known';
import {
  aiProviderReasons,
  signUpModes,
  whoCanJoinReasons,
  type AdminSetupView,
  type SignUpSettings,
} from './AdminSetupApi';

// Each reply is parsed JSON, so each closed set goes through `known` before any screen sees it.
export function readAdminSetup(reply: AdminSetupView): AdminSetupView {
  const { aiProvider, whoCanJoin } = reply;
  return {
    aiProvider: {
      ...aiProvider,
      reason: aiProvider.reason === null ? null : known(aiProviderReasons, aiProvider.reason),
    },
    whoCanJoin: {
      ...whoCanJoin,
      reason: whoCanJoin.reason === null ? null : known(whoCanJoinReasons, whoCanJoin.reason),
    },
  };
}

export function readSignUp(reply: SignUpSettings): SignUpSettings {
  return { ...reply, mode: known(signUpModes, reply.mode) };
}

// Whether the Who can join step applies. A reason this build doesn't know follows the server's own `show`.
export function whoCanJoinApplies(step: AdminSetupView['whoCanJoin']): boolean {
  return step.reason === 'unknown' ? step.show : step.reason !== 'not_google';
}
