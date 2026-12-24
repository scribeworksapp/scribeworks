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
    modes: reply.modes.map((mode) => {
      const id = known(cleanupModes, mode.id);
      // Only a mode this build can't tell by id needs the flag, so a reply of known modes passes through as sent.
      return id === 'unknown' && mode.id === reply.defaultMode
        ? { ...mode, id, isDefault: true }
        : { ...mode, id };
    }),
    model: { ...reply.model, state: known(cleanupModelStates, reply.model.state) },
  };
}
