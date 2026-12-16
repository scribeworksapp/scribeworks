import { known } from '../compat/known';
import {
  cleanupActionKinds,
  cleanupBannerKinds,
  cleanupModes,
  cleanupOpenIns,
  cleanupStates,
  type CleanupView,
} from './types';

// The reply is parsed JSON, so each closed set goes through `known` before any screen sees it.
export function readCleanup(reply: CleanupView): CleanupView {
  return {
    ...reply,
    state: known(cleanupStates, reply.state),
    mode: reply.mode === null ? null : known(cleanupModes, reply.mode),
    defaultMode: known(cleanupModes, reply.defaultMode),
    openIn: known(cleanupOpenIns, reply.openIn),
    banner:
      reply.banner === null
        ? null
        : {
            ...reply.banner,
            kind: known(cleanupBannerKinds, reply.banner.kind),
            action:
              reply.banner.action === null
                ? null
                : {
                    ...reply.banner.action,
                    kind: known(cleanupActionKinds, reply.banner.action.kind),
                  },
          },
    modes: reply.modes.map((option) => ({ ...option, id: known(cleanupModes, option.id) })),
  };
}
