import { describe, expect, it } from 'vitest';
import type { NearbyDevice } from '../../core/devices/NearbyDevicesStore';
import { notNearbyLine, recorderCards } from './recorderCards';

const near = (id: string): NearbyDevice => ({
  sourceKind: 'plaud',
  id,
  name: `Recorder ${id}`,
  newCount: 1,
  state: 'idle',
  progress: 0,
});
const source = (id: string, backgroundCopy = true) => ({
  id,
  name: `Recorder ${id}`,
  settings: () => ({ deleteAfterCopy: false, backgroundCopy }),
});

describe('recorderCards', () => {
  it('has one card per paired recorder, in range or not', () => {
    const cards = recorderCards([source('a'), source('b')], [near('b')]);
    expect(cards.map((c) => [c.id, c.device?.id ?? null])).toEqual([
      ['a', null],
      ['b', 'b'],
    ]);
  });

  it('keeps the order when a recorder comes into range', () => {
    const before = recorderCards([source('a'), source('b')], []);
    const after = recorderCards([source('a'), source('b')], [near('b')]);
    expect(after.map((c) => c.id)).toEqual(before.map((c) => c.id));
  });

  it('puts a recorder in range that is not paired after the paired ones', () => {
    const cards = recorderCards([source('a')], [near('z'), near('a')]);
    expect(cards.map((c) => c.id)).toEqual(['a', 'z']);
  });

  it('has no card without a recorder', () => {
    expect(recorderCards([], [])).toEqual([]);
  });

  it('says only "Not nearby" when its background copy is off', () => {
    expect(recorderCards([source('a', false)], [])[0].notNearbyLine).toBe('Not nearby');
    expect(notNearbyLine(true)).toBe("Not nearby · copies when it's in range");
  });
});
