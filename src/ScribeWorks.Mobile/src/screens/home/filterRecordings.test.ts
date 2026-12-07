import { describe, expect, it } from 'vitest';
import type { LocalRecording } from '../../core/recordings/types';
import { filterRecordings } from './filterRecordings';

const row = (id: string, title: string, sourceKind: 'plaud' | 'mic'): LocalRecording =>
  ({ id, title, sourceKind }) as LocalRecording;

const rows = [
  row('1', 'Design review: onsite', 'plaud'),
  row('2', 'Voice note: contractor', 'mic'),
  row('3', 'Recorder · 5 Dec 07:15', 'plaud'),
];

const ids = (r: LocalRecording[]) => r.map((x) => x.id);

describe('filterRecordings', () => {
  it('returns every row when there is no source and no query', () => {
    expect(ids(filterRecordings(rows, null, ''))).toEqual(['1', '2', '3']);
  });

  it('matches the title ignoring case', () => {
    expect(ids(filterRecordings(rows, null, 'DESIGN'))).toEqual(['1']);
  });

  it('ignores spaces around the query', () => {
    expect(ids(filterRecordings(rows, null, '  voice '))).toEqual(['2']);
  });

  it('treats a blank query as no query', () => {
    expect(ids(filterRecordings(rows, null, '   '))).toEqual(['1', '2', '3']);
  });

  it('applies the source and the query together', () => {
    expect(ids(filterRecordings(rows, 'plaud', 'review'))).toEqual(['1']);
    expect(ids(filterRecordings(rows, 'mic', 'design'))).toEqual([]);
  });

  it('returns nothing when no title matches', () => {
    expect(filterRecordings(rows, null, 'zzz')).toEqual([]);
  });
});
