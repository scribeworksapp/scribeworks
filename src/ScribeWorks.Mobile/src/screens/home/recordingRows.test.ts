import { describe, expect, it } from 'vitest';
import {
  accessLabel,
  durationLabel,
  groupRows,
  rowMeta,
  rowWhen,
  sharedMeta,
} from './recordingRows';

describe('durationLabel', () => {
  it.each([
    [0, '0:00'],
    [192000, '3:12'],
    [3725000, '1:02:05'],
  ])('formats %i ms as %s', (ms, label) => {
    expect(durationLabel(ms)).toBe(label);
  });
});

describe('groupRows', () => {
  const at = (recordedAt: string) =>
    ({ id: recordedAt, recordedAt, sourceName: 'Recorder', durationMs: 60000 }) as never;

  it('splits into today, this week and earlier by the day in the row offset', () => {
    const now = new Date(2026, 11, 5, 10, 48);
    const groups = groupRows(
      [
        at('2026-12-05T00:10:00+07:00'),
        at('2026-11-29T09:00:00+07:00'),
        at('2026-11-20T09:00:00Z'),
      ],
      now,
    );

    expect(groups.map((g) => [g.label, g.rows.length])).toEqual([
      ['TODAY', 1],
      ['THIS WEEK', 1],
      ['EARLIER', 1],
    ]);
  });

  it('adds the weekday to the meta of a row from this week, and the date to an earlier one', () => {
    expect(rowMeta(at('2026-12-02T12:44:00+07:00'), 'week')).toBe('Recorder · Wed 12:44 · 1:00');
    expect(rowMeta(at('2026-11-20T09:00:00Z'), 'earlier')).toBe('Recorder · 20 Nov 09:00 · 1:00');
  });
});

describe('sharedMeta', () => {
  it('puts the owner first, then the server labels', () => {
    expect(
      sharedMeta({
        ownerName: 'Priya Shah',
        recordedLabel: '2 Dec 2026, 09:05',
        lengthLabel: '47:31',
      } as never),
    ).toBe('Priya Shah · 2 Dec 2026, 09:05 · 47:31');
  });
});

describe('rowWhen', () => {
  const row = { recordedAt: '2026-12-02T12:44:00+07:00' } as never;

  it('is the clock time today, the weekday and time this week, and the date and time before', () => {
    expect(rowWhen(row)).toBe('12:44');
    expect(rowWhen(row, 'week')).toBe('Wed 12:44');
    expect(rowWhen(row, 'earlier')).toBe('2 Dec 12:44');
  });
});

describe('accessLabel', () => {
  const row = (access: string, sharingLabel: string | null) => ({ access, sharingLabel }) as never;

  it.each([
    ['link', null, 'Link'],
    ['view', null, 'View'],
    ['owner', null, 'View'],
    ['unknown', 'Team space', 'Team space'],
    ['unknown', null, null],
  ])('%s with label %s shows %s', (access, label, shown) => {
    expect(accessLabel(row(access, label))).toBe(shown);
  });
});
