import type { DeviceRecordingItem } from '../../core/sources/DeviceSource';

const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// "5 Dec 10:02", read from the ISO string in its own offset (no Date, so the zone never shifts it).
export function deviceRowLabel(recordedAt: string): string {
  const m = /^\d{4}-(\d{2})-(\d{2})T(\d{2}:\d{2})/.exec(recordedAt);
  if (!m) return recordedAt;
  return `${Number(m[2])} ${months[Number(m[1]) - 1]} ${m[3]}`;
}

function pad(n: number): string {
  return String(n).padStart(2, '0');
}

// "06:51", or "1:02:03" from an hour up (the mock-up zero-pads minutes on this screen).
export function deviceClockLabel(ms: number): string {
  const total = Math.floor(ms / 1000);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(sec)}` : `${pad(m)}:${pad(sec)}`;
}

// "19.4 MB", "375 MB" from 100 MB up, or "1.4 GB" from a thousand MB up, so the longest label stays short.
export function sizeLabel(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  const mb = bytes / 1_000_000;
  return mb >= 100 ? `${Math.round(mb)} MB` : `${mb.toFixed(1)} MB`;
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
