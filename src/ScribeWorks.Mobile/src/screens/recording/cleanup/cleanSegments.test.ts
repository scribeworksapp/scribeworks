import { describe, expect, it } from 'vitest';
import type { CleanupFix, CleanupView } from '../../../core/cleanup/types';
import { hasCleanText, textParts, transcriptRows } from './cleanSegments';

const fix = (start: number, end: number): CleanupFix => ({
  start,
  end,
  heardAs: 'x',
  writeAs: 'y',
  listLabel: 'Your vocabulary',
});

const view = (openIn: 'clean' | 'raw', withText: boolean): CleanupView =>
  ({
    openIn,
    segments: withText
      ? [
          {
            index: 3,
            startMs: 5000,
            timeLabel: '00:05',
            text: 'Clean.',
            paragraphStart: true,
            keptRaw: false,
            fixes: [],
          },
        ]
      : null,
  }) as CleanupView;

describe('cleanSegments', () => {
  it('transcriptRows_WithoutCleanText_ShouldBeRaw', () => {
    const raw = [{ startMs: 0, endMs: 1, text: 'raw' }];
    expect(transcriptRows(raw, view('clean', false), 'clean')[0].text).toBe('raw');
    expect(transcriptRows(raw, view('clean', true), 'raw')[0].text).toBe('raw');
    expect(transcriptRows(raw, null, 'clean')[0].text).toBe('raw');
  });

  it('transcriptRows_Clean_ShouldKeepRawIndexAndParagraph', () => {
    const rows = transcriptRows(
      [{ startMs: 0, endMs: 1, text: 'raw' }],
      view('clean', true),
      'clean',
    );
    expect(rows).toEqual([
      { index: 3, startMs: 5000, text: 'Clean.', paragraphStart: true, fixes: [] },
    ]);
  });

  it('textParts_ShouldSplitAtFixesAndIgnoreBadSpans', () => {
    expect(textParts('We use kubectl now', [fix(7, 14), fix(40, 50)])).toEqual([
      { text: 'We use ', fix: false },
      { text: 'kubectl', fix: true },
      { text: ' now', fix: false },
    ]);
  });
});

describe('cleanSegments with a state this build does not know', () => {
  it('shows the raw text, whatever the view carries', () => {
    const unknown = { ...view('clean', true), state: 'unknown' } as CleanupView;
    const raw = [{ startMs: 0, endMs: 1, text: 'raw' }];
    const rows = transcriptRows(raw, unknown, 'clean');
    expect(rows).toHaveLength(1);
    expect(rows[0].text).toBe('raw');
    expect(hasCleanText(unknown)).toBe(false);
  });
});
