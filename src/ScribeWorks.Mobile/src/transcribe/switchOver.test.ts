import { describe, expect, it } from 'vitest';
import type { HeadStartPiece } from '../core/headStart/HeadStart';
import { dropChangedLanguages, pickSwitchOver } from './switchOver';

const piece = (startMs: number, endMs: number, codes: string[] = ['en']): HeadStartPiece => ({
  startMs,
  endMs,
  text: `at ${startMs}`,
  levelDb: -20,
  codes,
});

describe('pickSwitchOver', () => {
  it('SwitchOver_FallsInTheLastGap', () => {
    // Gaps of 400 ms (too short), 700 ms and 1000 ms; the last long enough one is the one before the third piece.
    const pieces = [piece(1000, 3000), piece(3400, 5000), piece(5700, 8000), piece(9000, 12_000)];
    const picked = pickSwitchOver({ pieces, coveredToMs: 12_000 });
    expect(picked.coveredToMs).toBe(8500);
    expect(picked.pieces).toEqual(pieces.slice(0, 3));
  });

  it('SwitchOver_UsesTheLastGapOfAtLeast600ms', () => {
    const pieces = [piece(1000, 3000), piece(3600, 5000), piece(5599, 8000)];
    // 600 ms counts, 599 ms does not.
    expect(pickSwitchOver({ pieces, coveredToMs: 8000 })).toEqual({
      pieces: pieces.slice(0, 1),
      coveredToMs: 3300,
    });
  });

  it('SwitchOver_WithoutAGapInTwoMinutes_Is150msBeforeCoveredTo', () => {
    const pieces = [piece(300, 3000), piece(3300, 6000), piece(6300, 9000)];
    expect(pickSwitchOver({ pieces, coveredToMs: 9000 })).toEqual({ pieces, coveredToMs: 8850 });
  });

  it('SwitchOver_WithAGapOlderThanTwoMinutes_IsNotUsed', () => {
    const pieces = [piece(300, 3000), piece(79_999, 90_000), piece(90_200, 140_000)];
    // The 77 s gap ends 120.001 s before coveredTo: out of reach.
    expect(pickSwitchOver({ pieces, coveredToMs: 200_000 })).toEqual({
      pieces,
      coveredToMs: 199_850,
    });
  });

  it('SwitchOver_WithAGapJustInsideTwoMinutes_IsUsed', () => {
    const pieces = [piece(300, 3000), piece(80_000, 90_000), piece(90_200, 140_000)];
    expect(pickSwitchOver({ pieces, coveredToMs: 200_000 })).toEqual({
      pieces: pieces.slice(0, 1),
      coveredToMs: 41_500,
    });
  });

  it('SwitchOver_WithOnePieceAfterAPause_StartsBeforeIt', () => {
    const pieces = [piece(5000, 8000)];
    expect(pickSwitchOver({ pieces, coveredToMs: 9000 })).toEqual({ pieces: [], coveredToMs: 0 });
  });

  it('SwitchOver_WithOnePieceRightAtTheStart_KeepsItAnd150msBeforeCoveredTo', () => {
    const pieces = [piece(300, 8000)];
    expect(pickSwitchOver({ pieces, coveredToMs: 8000 })).toEqual({ pieces, coveredToMs: 7850 });
  });

  it('SwitchOver_WhenLanguagesDropEveryPiece_StartsAt0', () => {
    const pieces = [piece(5000, 8000, ['en']), piece(8200, 9000, ['en'])];
    const dropped = dropChangedLanguages({ pieces, coveredToMs: 6000 }, [
      { fromMs: 0, codes: ['th'] },
    ]);
    expect(dropped).toEqual({ pieces: [], coveredToMs: 0 });
    expect(pickSwitchOver(dropped)).toEqual({ pieces: [], coveredToMs: 0 });
  });

  it('SwitchOver_WithNoPieces_StartsAt0', () => {
    // Pieces hold only phrases that gave text, so covered silence says nothing about speech the model left out.
    expect(pickSwitchOver({ pieces: [], coveredToMs: 300_000 })).toEqual({
      pieces: [],
      coveredToMs: 0,
    });
  });

  it('SwitchOver_WithCoveredToUnder150ms_NeverGoesBelow0', () => {
    expect(pickSwitchOver({ pieces: [piece(0, 100)], coveredToMs: 100 })).toEqual({
      pieces: [piece(0, 100)],
      coveredToMs: 0,
    });
  });

  it('SwitchOver_WithFractionalTimes_IsAWholeMillisecond', () => {
    const pieces = [piece(1000, 3000.5), piece(3801.5, 5000)];
    expect(pickSwitchOver({ pieces, coveredToMs: 5000.5 }).coveredToMs).toBe(3401);
    expect(pickSwitchOver({ pieces: [piece(300, 5000.5)], coveredToMs: 5000.5 }).coveredToMs).toBe(
      4851,
    );
  });
});

describe('dropChangedLanguages', () => {
  const spans = [
    { fromMs: 0, codes: ['en', 'th'] },
    { fromMs: 6000, codes: ['en'] },
  ];

  it('KeepsEveryPieceDecodedWithTheCodesNow_IgnoringOrder', () => {
    const pieces = [piece(0, 3000, ['th', 'en']), piece(7000, 9000, ['en'])];
    expect(dropChangedLanguages({ pieces, coveredToMs: 9000 }, spans)).toEqual({
      pieces,
      coveredToMs: 9000,
    });
  });

  it('DropsFromTheFirstPieceThatDiffers_AndCoversToTheEndOfTheLastKept', () => {
    const pieces = [
      piece(0, 3000, ['en', 'th']),
      piece(4000, 5000, ['en', 'th']),
      piece(6500, 8000, ['en', 'th']),
      piece(9000, 10_000, ['en']),
    ];
    expect(dropChangedLanguages({ pieces, coveredToMs: 10_000 }, spans)).toEqual({
      pieces: pieces.slice(0, 2),
      coveredToMs: 5000,
    });
  });

  it('DropsAPieceWithAnEmptyCodeListWhenTheRowHasCodes', () => {
    const pieces = [piece(0, 3000, [])];
    expect(dropChangedLanguages({ pieces, coveredToMs: 3000 }, spans).pieces).toEqual([]);
  });
});
