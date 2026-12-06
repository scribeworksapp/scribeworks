import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// RecordControl runs in the widget extension and can't link the pod: it meets LockStartStore only through strings.
const root = join(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

const store = read('modules/lock-card/ios/LockStartStore.swift');
const control = read('targets/lock-card/RecordControl.swift');
const snapshot = read('targets/lock-card/RecordControlSnapshot.swift');
const intents = read('targets/lock-card/_shared/LockStartIntents.swift');

const constant = (source: string, name: string) => {
  const match = source.match(new RegExp(`static let ${name} = "([^"]+)"`));
  if (!match) throw new Error(`no "static let ${name}" in the source`);
  return match[1];
};

describe('record control keys', () => {
  it('uses the control kind that the recorder reloads', () => {
    expect(control).toContain('kind: LockStartShared.controlKind');
    expect(constant(intents, 'controlKind')).toBe(constant(store, 'controlKind'));
    expect(constant(store, 'controlKind')).toBe('app.scribeworks.record');
  });

  it('reads the phase and start-time keys the recorder writes', () => {
    expect(constant(snapshot, 'phaseKey')).toBe(constant(store, 'phaseKey'));
    expect(constant(snapshot, 'startedAtMsKey')).toBe(constant(store, 'startedAtMsKey'));
  });

  it('reads the same App Group as the recorder', () => {
    expect(constant(snapshot, 'groupId')).toBe(constant(store, 'groupId'));
  });

  it('reads the phase values the recorder writes', () => {
    expect(snapshot).toContain('"recording"');
    expect(snapshot).toContain('"paused"');
    expect(snapshot).toContain('"idle"');
  });

  it('names exactly one intent type, RecordControlIntent', () => {
    const intentTypes = new Set(control.match(/\b\w+Intent\b/g));
    expect([...intentTypes]).toEqual(['RecordControlIntent']);
  });
});
