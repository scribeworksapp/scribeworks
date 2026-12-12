import { describe, expect, it } from 'vitest';
import { clearDrag, dropIndex, releaseDrag, shiftFor, type HeldState } from './dragOrder';

const heights = [60, 40, 60];

describe('dropIndex', () => {
  it('stays put without a move', () => {
    expect(dropIndex(1, 0, heights, 3)).toBe(1);
  });
  it('moves down when the middle passes the next row', () => {
    expect(dropIndex(0, 60, heights, 3)).toBe(1);
    expect(dropIndex(0, 120, heights, 3)).toBe(2);
  });
  it('moves up', () => {
    expect(dropIndex(2, -80, heights, 3)).toBe(0);
  });
  it('clamps to the list', () => {
    expect(dropIndex(0, 900, heights, 3)).toBe(2);
    expect(dropIndex(2, -900, heights, 3)).toBe(0);
  });
  it('never lands past the last row when heights holds a removed row', () => {
    // Three rows were laid out, then the last was removed: two remain.
    expect(dropIndex(0, 900, heights, 2)).toBe(1);
    expect(dropIndex(1, 500, heights, 2)).toBe(1);
  });
  it('has no place for an empty list', () => {
    expect(dropIndex(0, 10, [], 0)).toBe(0);
  });
});

describe('shiftFor', () => {
  it('moves rows between the old and the new place', () => {
    expect(shiftFor(1, 0, 2, 60)).toBe(-60);
    expect(shiftFor(2, 0, 2, 60)).toBe(-60);
    expect(shiftFor(0, 2, 0, 60)).toBe(60);
    expect(shiftFor(1, 2, 0, 60)).toBe(60);
  });
  it('leaves the others alone', () => {
    expect(shiftFor(0, 0, 2, 60)).toBe(0);
    expect(shiftFor(2, 0, 1, 60)).toBe(0);
    expect(shiftFor(1, 1, 1, 60)).toBe(0);
  });
});

const held = (from: number, over: number, y: number): HeldState => ({
  active: { value: from },
  over: { value: over },
  y: { value: y },
  owner: { value: 1 },
});
const isClear = (s: HeldState) =>
  s.active.value === -1 && s.over.value === -1 && s.y.value === 0 && s.owner.value === 0;

describe('releaseDrag', () => {
  it('leaves the state alone when the order changes, until the list has rendered', () => {
    const state = held(0, 2, 130);
    let settled = false;
    const to = releaseDrag(state, 0, () => {
      settled = true;
    });
    expect(to).toBe(2);
    expect(settled).toBe(false);
    expect(state).toEqual(held(0, 2, 130));
    clearDrag(state);
    expect(isClear(state)).toBe(true);
  });

  it('plays the row back and then clears the state when it is dropped where it was', () => {
    const state = held(1, 1, 12);
    let finish: (() => void) | undefined;
    const to = releaseDrag(state, 1, (done) => {
      finish = done;
    });
    expect(to).toBeNull();
    expect(isClear(state)).toBe(false);
    finish?.();
    expect(isClear(state)).toBe(true);
  });

  it('clears at once when the settle finishes at once (Reduce Motion)', () => {
    const state = held(1, 1, 12);
    expect(releaseDrag(state, 1, (done) => done())).toBeNull();
    expect(isClear(state)).toBe(true);
  });
});
