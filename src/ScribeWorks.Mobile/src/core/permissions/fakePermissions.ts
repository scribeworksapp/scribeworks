import type { PermissionId, PermissionState, Permissions } from './types';

// Default: everything allowed, background unsupported. A request on an 'ask' permission is allowed unless `refuse`
// names it, which turns it into 'denied' (the system won't ask again).
export function createFakePermissions(
  initial: Partial<Record<PermissionId, PermissionState>> = {},
  refuse: readonly PermissionId[] = [],
): Permissions & { opened: PermissionId[] } {
  const states: Record<PermissionId, PermissionState> = {
    microphone: 'allowed',
    notifications: 'allowed',
    background: 'unsupported',
    ...initial,
  };
  const opened: PermissionId[] = [];
  return {
    opened,
    state: async (id) => states[id],
    async request(id) {
      if (states[id] === 'ask') states[id] = refuse.includes(id) ? 'denied' : 'allowed';
      return states[id];
    },
    async openSettings(id) {
      opened.push(id);
    },
  };
}
