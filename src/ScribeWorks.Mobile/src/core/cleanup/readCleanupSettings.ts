import { known } from '../compat/known';
import {
  cleanupModelStates,
  cleanupModes,
  cleanupOpenIns,
  type CleanupSettingsView,
} from './types';

// The reply is parsed JSON, so each closed set goes through `known` before any screen sees it.
export function readCleanupSettings(reply: CleanupSettingsView): CleanupSettingsView {
  return {
    ...reply,
    openIn: known(cleanupOpenIns, reply.openIn),
    defaultMode: known(cleanupModes, reply.defaultMode),
    modes: reply.modes.map((mode) => ({
      ...mode,
      id: known(cleanupModes, mode.id),
      isDefault: mode.id === reply.defaultMode,
    })),
    model: { ...reply.model, state: known(cleanupModelStates, reply.model.state) },
  };
}
