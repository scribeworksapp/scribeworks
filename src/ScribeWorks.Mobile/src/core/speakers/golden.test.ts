import { describe, expect, it } from 'vitest';
import { golden, shapeDiff } from '../../upload/goldenShape';
import { createFakeSpeakersApi } from './fakeSpeakersApi';

describe('fake speakers api against the golden file', () => {
  it('get returns the shape of recording-page-speakers.json', async () => {
    const { speakers, segments } = await createFakeSpeakersApi().get('server-1');
    const expected = golden('speakers/recording-page-speakers.json') as {
      speakers: unknown;
      segments: unknown;
    };

    expect(shapeDiff(speakers, expected.speakers, '$.speakers')).toEqual([]);
    expect(shapeDiff(segments, expected.segments, '$.segments')).toEqual([]);
  });

  it('each row talk, lines and samples agree with the segments', async () => {
    const { speakers, segments } = await createFakeSpeakersApi().get('server-1');

    for (const row of speakers.rows) {
      const mine = segments.filter((s) => s.speakerId === row.id);
      expect(row.lines).toBe(mine.length);
      expect(row.isShort).toBe(mine.reduce((n, s) => n + s.endMs - s.startMs, 0) < 20_000);
      for (const sample of row.samples)
        expect(mine.some((s) => s.startMs === sample.startMs && s.endMs === sample.endMs)).toBe(
          true,
        );
    }
    expect(speakers.rows.reduce((n, r) => n + r.sharePct, 0)).toBe(100);
  });
});
