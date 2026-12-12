import { describe, expect, it } from 'vitest';
import { dropIndex, shiftFor } from './dragOrder';

const heights = [60, 40, 60];

describe('dropIndex', () => {
  it('stays put without a move', () => {
    expect(dropIndex(1, 0, heights)).toBe(1);
  });
  it('moves down when the middle passes the next row', () => {
    expect(dropIndex(0, 60, heights)).toBe(1);
    expect(dropIndex(0, 120, heights)).toBe(2);
  });
  it('moves up', () => {
    expect(dropIndex(2, -80, heights)).toBe(0);
  });
  it('clamps to the list', () => {
    expect(dropIndex(0, 900, heights)).toBe(2);
    expect(dropIndex(2, -900, heights)).toBe(0);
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
