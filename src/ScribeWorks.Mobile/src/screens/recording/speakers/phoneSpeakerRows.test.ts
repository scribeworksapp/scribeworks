import { describe, expect, it } from 'vitest';
import { turnsFourSpeakers } from '../../../core/recordings/speakerRows.fixture';
import type { Segment } from '../../../core/recordings/types';
import { phoneSpeakerRows } from './phoneSpeakerRows';

const MIN = 60_000;

// One line per turn, so lines and turns agree.
const segments: Segment[] = turnsFourSpeakers.map((t, i) => ({
  startMs: t.startMs,
  endMs: t.endMs,
  text: `Line ${i + 1}.`,
  speaker: t.speaker,
}));

describe('phoneSpeakerRows', () => {
  it('Rows_WithOwnerNumber_ShouldMarkThatRowSuggested', () => {
    const { rows } = phoneSpeakerRows(segments, turnsFourSpeakers, {}, 3);
    expect(rows.map((r) => r.match)).toEqual([null, null, 'suggested', null]);
  });

  it('Rows_WithANamedOwner_ShouldClearTheMark', () => {
    const { rows } = phoneSpeakerRows(segments, turnsFourSpeakers, { 3: 'Joel' }, 3);
    expect(rows.every((r) => r.match === null)).toBe(true);
  });

  it('Rows_WithANameOnAnotherSpeaker_ShouldKeepTheOwnersMark', () => {
    const { rows } = phoneSpeakerRows(segments, turnsFourSpeakers, { 1: 'Lena' }, 3);
    expect(rows.map((r) => r.match)).toEqual([null, null, 'suggested', null]);
  });

  it('Rows_WithABlankOrWhitespaceOwnerName_ShouldKeepTheMark', () => {
    for (const name of ['', '   ']) {
      const { rows } = phoneSpeakerRows(segments, turnsFourSpeakers, { 3: name }, 3);
      expect(rows.map((r) => r.match)).toEqual([null, null, 'suggested', null]);
    }
  });

  it('Rows_WithoutOwnerNumber_ShouldLeaveMatchNull', () => {
    for (const owner of [undefined, null]) {
      const { rows } = phoneSpeakerRows(segments, turnsFourSpeakers, {}, owner);
      expect(rows.every((r) => r.match === null)).toBe(true);
    }
  });

  it('Rows_WithAnOwnerNumberNoRowHas_ShouldChangeNothing', () => {
    const { rows } = phoneSpeakerRows(segments, turnsFourSpeakers, {}, 9);
    expect(rows.every((r) => r.match === null)).toBe(true);
  });

  it('Rows_ShouldAllHaveMatchNull', () => {
    const { rows } = phoneSpeakerRows(segments, turnsFourSpeakers, { 1: 'Lena' });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.match === null)).toBe(true);
  });

  it('Rows_ForFourSpeakers_ShouldBeInNumberOrderWithSharesFromTheTurns', () => {
    const { rows } = phoneSpeakerRows(segments, turnsFourSpeakers, {});
    expect(rows.map((r) => r.number)).toEqual([1, 2, 3, 4]);
    // Speaker 1: 2 + 2 + 2 + 2 = 8 of 25 minutes.
    expect(rows[0]).toMatchObject({
      id: 'speaker-1',
      label: 'Speaker 1',
      name: null,
      initials: '1',
      tint: 1,
      sharePct: 32,
      lines: 4,
      talkLabel: '8:00',
    });
    expect(rows.reduce((sum, r) => sum + r.sharePct, 0)).toBeGreaterThanOrEqual(99);
  });

  it('Rows_WithAName_ShouldUseItForLabelAndInitials', () => {
    const { rows } = phoneSpeakerRows(segments, turnsFourSpeakers, { 2: 'Lena Fischer' });
    expect(rows[1]).toMatchObject({ name: 'Lena Fischer', label: 'Lena Fischer', initials: 'LF' });
    expect(rows[0].name).toBeNull();
  });

  it('Rows_AboveSix_ShouldGetTheGreyTint', () => {
    const many: Segment[] = Array.from({ length: 7 }, (_, i) => ({
      startMs: i * MIN,
      endMs: (i + 1) * MIN,
      text: 'x',
      speaker: i + 1,
    }));
    expect(phoneSpeakerRows(many, [], {}).rows[6].tint).toBe(0);
  });

  it('Rows_WithNoTurns_ShouldTakeTalkTimeFromTheSegments', () => {
    const { rows } = phoneSpeakerRows(segments, [], {});
    expect(rows[0].sharePct).toBe(32);
  });

  it('Rows_SamplesAreTheLongestLinesInTimeOrder', () => {
    const { rows } = phoneSpeakerRows(segments, turnsFourSpeakers, {});
    expect(rows[0].samples).toHaveLength(3);
    const starts = rows[0].samples.map((s) => s.startMs);
    expect(starts).toEqual([...starts].sort((a, b) => a - b));
  });

  it('Segments_ShouldCarryTheSpeakerIdAndANullForNoSpeaker', () => {
    const view = phoneSpeakerRows(
      [
        { startMs: 0, endMs: 1000, text: 'a', speaker: 1 },
        { startMs: 1000, endMs: 2000, text: 'b', speaker: null },
        { startMs: 2000, endMs: 3000, text: 'c' },
      ],
      [],
      {},
    );
    expect(view.segments.map((s) => s.speakerId)).toEqual(['speaker-1', null, null]);
    expect(view.segments[1].timeLabel).toBe('00:00:01');
    expect(view.rows).toHaveLength(1);
  });

  it('Segments_OfAMixedRecording_ShouldCarryTheTagOfLinesOutsideTheMainLanguage', () => {
    const mixed: Segment[] = segments.map((s, i) => ({
      ...s,
      text: i === 1 ? 'สวัสดีครับ' : 'Hello there my friend',
      language: i === 1 ? 'th' : 'en',
    }));
    const view = phoneSpeakerRows(mixed, turnsFourSpeakers, {});
    expect(view.segments.map((s) => s.languageTag)).toEqual(
      mixed.map((_, i) => (i === 1 ? 'TH' : null)),
    );
  });
});
