import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

// The LockCard pod and targets/lock-card/_shared can't see each other's types: they meet only through these strings.
const root = join(__dirname, '..');
const read = (path: string) => readFileSync(join(root, path), 'utf8');

const store = read('modules/lock-card/ios/LockStartStore.swift');
const recorder = read('modules/lock-card/ios/Recorder.swift');
const intents = read('targets/lock-card/_shared/LockStartIntents.swift');
const replies = read('targets/lock-card/_shared/LockStartReplies.swift');
const control = read('targets/lock-card/RecordControl.swift');

const constant = (source: string, name: string) => {
  const match = source.match(new RegExp(`static let ${name} = "([^"]+)"`));
  if (!match) throw new Error(`no "static let ${name}" in the source`);
  return match[1];
};

const outcomes = (source: string, enumName: string) => {
  const body = source.match(new RegExp(`enum ${enumName}: String \\{([^}]*)\\}`))?.[1] ?? '';
  return [...body.matchAll(/^\s*case (\w+)\s*$/gm)].map((m) => m[1]);
};

describe('lock-start strings', () => {
  it('spells the App Group, its keys and the control kind the same in the pod and in _shared', () => {
    const pairs: [string, string][] = [
      ['groupId', 'groupId'],
      ['controlKind', 'controlKind'],
      ['enabledKey', 'enabledKey'],
      ['readyKey', 'readyKey'],
      ['phaseKey', 'phaseKey'],
      ['startedAtMsKey', 'startedAtMsKey'],
    ];
    for (const [podName, sharedName] of pairs) {
      expect(constant(intents, sharedName), podName).toBe(constant(store, podName));
    }
    expect(constant(store, 'enabledKey')).toBe('lockStart.enabled');
    expect(constant(store, 'controlKind')).toBe('app.scribeworks.record');
  });

  it('uses the control kind from _shared in RecordControl', () => {
    expect(control).toContain('LockStartShared.controlKind');
  });

  it('spells the notification name the same in Recorder.swift and in the intents', () => {
    const name = constant(intents, 'notificationName');
    expect(name).toBe('ScribeWorksLockStart');
    expect(recorder).toContain(`Notification.Name("${name}")`);
  });

  it('spells the userInfo keys the same on both sides', () => {
    expect(recorder).toContain(`notification.userInfo?["${constant(intents, 'replyKey')}"]`);
    expect(recorder).toContain(`forKey: "${constant(intents, 'outcomeKey')}"`);
    expect(constant(intents, 'actionKey')).toBe('action');
  });

  it('spells the nine outcomes the same in the pod and in _shared', () => {
    const pod = outcomes(store, 'LockStartOutcome');
    expect(pod).toEqual([
      'started',
      'stopped',
      'alreadyRecording',
      'needsUnlock',
      'beforeFirstUnlock',
      'noMicPermission',
      'cardsOff',
      'noSpace',
      'startFailed',
    ]);
    expect(outcomes(replies, 'LockStartReply')).toEqual(pod);
  });
});
