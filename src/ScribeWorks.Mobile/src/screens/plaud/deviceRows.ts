import type { DeviceRecordingItem } from '../../core/sources/DeviceSource';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "5 Dec 10:02", read from the ISO string in its own offset (no Date, so the zone never shifts it).
export function deviceRowLabel(recordedAt: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(recordedAt);
  if (!m) return recordedAt;
  return `${Number(m[2])} ${months[Number(m[1]) - 1]} ${m[3]}`;
}

export function sizeLabel(bytes: number): string {
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export type DeviceRowState = 'copying' | 'next' | 'copied';

// Uncopied rows are "Next"; while the device is copying, the first of them is the one being copied.
export function deviceRowStates(items: DeviceRecordingItem[], copying: boolean): DeviceRowState[] {
  let first = true;
  return items.map((item) => {
    if (item.copied) return 'copied';
    const state = copying && first ? 'copying' : 'next';
    first = false;
    return state;
  });
}
