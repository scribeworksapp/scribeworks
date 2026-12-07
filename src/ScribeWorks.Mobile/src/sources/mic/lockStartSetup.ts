import type { LockCardNative } from '../../../modules/lock-card';
import type { CardPermission } from '../../core/recorder/CardPermission';
import type { LockStartSetup } from '../../core/recorder/LockStartSetup';
import type { MicPermissionPort } from '../../core/recorder/MicSource';
import { hasActionButton, phoneMaker } from '../../core/recorder/phoneShortcuts';

// What expo-device reports; passed in so Vitest uses fakes.
export interface DeviceInfo {
  manufacturer: string | null;
  modelId: string | null;
}

// The setup page's service: readiness from the native status, the mic and the card permission, and the asks.
// Everything it touches is passed in, so Vitest runs it with the fakes.
export function createLockStartSetup(
  lockCard: LockCardNative,
  micPermission: MicPermissionPort,
  cardPermission: CardPermission,
  platform: 'android' | 'ios',
  device: DeviceInfo,
  openSettingsApp: () => Promise<void>,
): LockStartSetup {
  return {
    async readiness() {
      const [status, mic, cards] = await Promise.all([
        lockCard.lockStartStatus(),
        micPermission.get(),
        cardPermission.enabled(),
      ]);
      return {
        ...status,
        mic: mic.granted ? 'allowed' : mic.canAskAgain ? 'ask' : 'denied',
        cards,
        platform,
        maker: phoneMaker(device.manufacturer),
        actionButton: platform === 'ios' ? hasActionButton(device.modelId) : null,
      };
    },
    setEnabled: (enabled) => lockCard.setLockStartEnabled(enabled),
    async requestMic() {
      const current = await micPermission.get();
      if (current.granted) return;
      if (!current.canAskAgain) return cardPermission.openSettings();
      await micPermission.request();
    },
    async requestCards() {
      if (!(await cardPermission.askOnce())) await cardPermission.openSettings();
    },
    requestAddTile: () => lockCard.requestAddTile(),
    // Neither catches: a failed native call or intent rejects to the screen.
    setRecordEntry: (enabled) => lockCard.setRecordEntryEnabled(enabled),
    async openButtonSettings() {
      if (platform === 'android') await openSettingsApp();
    },
  };
}
