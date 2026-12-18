import { describe, expect, it } from 'vitest';
import type { LocalRecording } from '../core/recordings/types';
import { createWindowWork } from './windowWork';

const rows = (patch: Partial<LocalRecording>) =>
  [
    { id: 'a', stage: 'transcribing', progress: 0, audioUploaded: false, ...patch },
  ] as LocalRecording[];

describe('windowWork', () => {
  it('counts transcription that got further, but not the same part done again', () => {
    const work = createWindowWork();
    work.opened(rows({ progress: 0.2 }));
    expect(work.delayAfter(rows({ stage: 'paused_battery', progress: 0.5 }), 0)).toBe(0);
    // resume() put the row back to the start, and the window only got as far as before.
    work.opened(rows({ stage: 'queued', progress: 0 }));
    expect(work.delayAfter(rows({ stage: 'paused_battery', progress: 0.5 }), 0)).toBe(60_000);
  });

  it('counts a window that closed before it looked at the rows as idle', () => {
    expect(createWindowWork().delayAfter(rows({ stage: 'transcribed' }), 0)).toBe(60_000);
  });

  it('keeps a longer delay that was asked for', () => {
    const work = createWindowWork();
    work.opened(rows({ stage: 'waiting_approval' }));
    expect(work.delayAfter(rows({ stage: 'waiting_approval' }), 3_600_000)).toBe(3_600_000);
  });
});
