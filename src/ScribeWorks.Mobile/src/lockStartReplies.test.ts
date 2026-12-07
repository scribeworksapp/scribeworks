import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

const root = join(__dirname, '..');
const replies = readFileSync(
  join(root, 'targets/lock-card/_shared/LockStartReplies.swift'),
  'utf8',
);

const cases = [
  ...replies.match(/enum LockStartReply[^{]*\{([^}]*)\}/)![1].matchAll(/^\s*case (\w+)\s*$/gm),
].map((m) => m[1]);
const mapping = replies.match(/lockStartReplyText[^=]*=\s*\[([\s\S]*?)\n\]/)![1];

const intents = readFileSync(
  join(root, 'targets/lock-card/_shared/LockStartIntents.swift'),
  'utf8',
);

describe('lock-start replies', () => {
  it('has a reply for every outcome string', () => {
    expect(cases).toHaveLength(9);
    for (const name of cases) expect(mapping, name).toMatch(new RegExp(`\\.${name}:`));
  });

  it('spells the S9-S15 texts exactly', () => {
    for (const text of [
      'Recording',
      'Saved',
      'Already recording',
      'Unlock to record',
      'Unlock once to record',
      "ScribeWorks can't use the microphone. Open the app to allow it.",
      'Turn on Live Activities for ScribeWorks to record from the lock screen.',
      'Not enough space to record.',
      "Couldn't start recording. Another app or a call is using the microphone.",
    ]) {
      expect(replies).toContain(`"${text}"`);
    }
  });

  it('reaches the S11 text from the intents', () => {
    expect(intents).toContain('lockStartFailedAfterUnlock');
  });

  it('never mentions a title', () => {
    const texts = [...replies.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
    for (const text of texts) expect(text.toLowerCase()).not.toContain('title');
  });
});
