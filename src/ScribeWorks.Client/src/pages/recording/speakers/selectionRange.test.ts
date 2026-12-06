import { describe, expect, it } from 'vitest';
import { selectionRange } from './selectionRange';

// Indexes are not positions: a split line has the highest index but sits in the middle.
const order = [6, 7, 20, 8, 9];

describe('selectionRange', () => {
  it('SelectsEveryLineBetweenTheAnchorAndTheClickInViewOrder', () => {
    expect(selectionRange(order, 7, 9)).toEqual([7, 20, 8, 9]);
  });

  it('WorksUpwardsToo', () => {
    expect(selectionRange(order, 9, 7)).toEqual([7, 20, 8, 9]);
  });

  it('ClickOnTheAnchorSelectsOneLine', () => {
    expect(selectionRange(order, 20, 20)).toEqual([20]);
  });

  it('WhenTheAnchorIsNotShown_ShouldSelectOnlyTheClickedLine', () => {
    expect(selectionRange(order, 99, 8)).toEqual([8]);
  });
});
