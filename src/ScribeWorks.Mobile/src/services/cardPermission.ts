import type { CardPermission } from '../core/recorder/CardPermission';

// TODO: the real one asks for notifications once (Android 13+), reads lockCardNative().cardsEnabled() and opens the
// system settings; this placeholder reports enabled and never asks.
export function createCardPermission(): CardPermission {
  return {
    enabled: async () => true,
    askOnce: async () => true,
    openSettings: async () => undefined,
  };
}
