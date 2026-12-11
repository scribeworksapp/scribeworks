import { describe, expect, it } from 'vitest';
import { transcriptTime } from './transcriptTime';

describe('transcriptTime', () => {
  it('transcriptTime: m:ss under an hour, h:mm:ss over it', () => {
    expect(transcriptTime(0, 0).label).toBe('0:00');
    expect(transcriptTime(65_000, 65_000).label).toBe('1:05');
    expect(transcriptTime(3_599_999, 3_599_999).label).toBe('59:59');
    expect(transcriptTime(3_600_000, 3_600_000).label).toBe('1:00:00');
    expect(transcriptTime(3_725_000, 3_725_000).label).toBe('1:02:05');
  });

  it('transcriptTime: column fits the longest time', () => {
    expect(transcriptTime(5_000, 2_000_000).width).toBe(44);
    expect(transcriptTime(5_000, 3_600_000).width).toBe(56);
    // The column is set by the longest line, so a short label in a long recording gets the wide column.
    expect(transcriptTime(65_000, 7_200_000)).toEqual({ label: '1:05', width: 56 });
  });
});
