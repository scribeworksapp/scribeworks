import { describe, expect, it } from 'vitest';
import type { Segment } from '../core/recordings/types';
import { createLineJoiner } from './lineJoiner';

function seg(
  startMs: number,
  endMs: number,
  speaker: number | null,
  language: string | undefined,
  text: string,
): Segment {
  return { startMs, endMs, text, speaker, ...(language ? { language } : {}) };
}

function run(lines: Segment[]): Segment[] {
  const out: Segment[] = [];
  const joiner = createLineJoiner((s) => out.push(s));
  lines.forEach((l) => joiner.push(l));
  joiner.flush();
  return out;
}

describe('createLineJoiner', () => {
  it('FragmentsOfOneSentenceJoin (1)', () => {
    expect(
      run([
        seg(0, 1000, 1, 'en', 'The next guardrail'),
        seg(1200, 2400, 1, 'en', 'that you need'),
        seg(2500, 3000, 1, 'en', 'is this.'),
      ]),
    ).toEqual([seg(0, 3000, 1, 'en', 'The next guardrail that you need is this.')]);
  });

  it('SentenceEndStopsTheJoin (2)', () => {
    const lines = [seg(0, 1000, 1, 'en', 'We shipped it.'), seg(1100, 2000, 1, 'en', 'Then we')];
    expect(run(lines)).toEqual(lines);
  });

  it('SpeakerChangeStopsTheJoin (3)', () => {
    const lines = [seg(0, 1000, 1, 'en', 'So the'), seg(1100, 2000, 2, 'en', 'plan is')];
    expect(run(lines)).toEqual(lines);
  });

  it('NoSpeakerJoinsNoSpeaker (4)', () => {
    expect(
      run([seg(0, 1000, null, 'en', 'So the'), seg(1100, 2000, null, 'en', 'plan is')]),
    ).toEqual([seg(0, 2000, null, 'en', 'So the plan is')]);
  });

  it('GapOfASecondStopsTheJoin (5)', () => {
    const apart = [seg(0, 1000, 1, 'en', 'So the'), seg(2000, 3000, 1, 'en', 'plan is')];
    expect(run(apart)).toEqual(apart);
    expect(run([seg(0, 1000, 1, 'en', 'So the'), seg(1999, 3000, 1, 'en', 'plan is')])).toEqual([
      seg(0, 3000, 1, 'en', 'So the plan is'),
    ]);
  });

  it('LanguageChangeStopsTheJoin (6)', () => {
    const lines = [seg(0, 1000, 1, 'en', 'So the'), seg(1100, 2000, 1, 'th', 'แผนคือ')];
    expect(run(lines)).toEqual(lines);
    expect(
      run([seg(0, 1000, 1, 'en', 'So the'), seg(1100, 2000, 1, undefined, 'plan is')]),
    ).toEqual([seg(0, 2000, 1, 'en', 'So the plan is')]);
  });

  it('JoinedLineNeverPassesThirtySeconds (7)', () => {
    const lines = Array.from({ length: 25 }, (_, i) =>
      seg(i * 1500, i * 1500 + 1400, 1, 'en', `w${i}`),
    );
    const out = run(lines);
    expect(out.length).toBe(2);
    expect(out[0].endMs - out[0].startMs).toBeLessThanOrEqual(30000);
    expect(out[1].startMs).toBe(out[0].endMs + 100);
    expect(out.map((o) => o.text).join(' ')).toBe(lines.map((l) => l.text).join(' '));
  });

  it('FullWidthSentenceEndsStopTheJoin (8)', () => {
    for (const [lang, text] of [
      ['en', 'And then?'],
      ['en', 'Done!'],
      ['en', 'Well…'],
      ['en', 'He said "stop."'],
      ['ja', 'そうです。'],
      ['ja', 'ほんと？'],
      ['ja', 'やった！'],
    ]) {
      const lines = [seg(0, 1000, 1, lang, text), seg(1100, 2000, 1, lang, 'next')];
      expect(run(lines)).toEqual(lines);
    }
  });

  it('BareStopBeforeALowercasePieceJoinsWithoutTheStop (9)', () => {
    expect(
      run([
        seg(0, 14000, 1, 'en', 'we can just have a conversation and then copy, paste.'),
        seg(14000, 16000, 1, 'en', 'from the transcription into the agent.'),
      ]),
    ).toEqual([
      seg(
        0,
        16000,
        1,
        'en',
        'we can just have a conversation and then copy, paste from the transcription into the agent.',
      ),
    ]);
  });

  it('OnlyABareStopGivesWayToALowercasePiece (10)', () => {
    for (const text of [
      'And then?',
      'Done!',
      'Well…',
      'It will be one...',
      'He said "stop."',
      'We shipped it.',
    ]) {
      const next = text === 'We shipped it.' ? 'Then we' : 'one pull from all supply';
      const lines = [seg(0, 1000, 1, 'en', text), seg(1100, 2000, 1, 'en', next)];
      expect(run(lines)).toEqual(lines);
    }
    const otherSpeaker = [
      seg(0, 1000, 1, 'en', 'What are you going to'),
      seg(1100, 2000, 2, 'en', 'I think that is fine.'),
      seg(2100, 3000, 1, 'en', 'work on.'),
    ];
    expect(run(otherSpeaker)).toEqual(otherSpeaker);
  });

  it('FlushEmitsTheHeldLineOnce', () => {
    const out: Segment[] = [];
    const joiner = createLineJoiner((s) => out.push(s));
    joiner.push(seg(0, 1000, 1, 'en', 'So the'));
    expect(out).toEqual([]);
    joiner.flush();
    joiner.flush();
    expect(out).toEqual([seg(0, 1000, 1, 'en', 'So the')]);
    joiner.push(seg(1100, 2000, 1, 'en', 'plan'));
    joiner.flush();
    expect(out).toHaveLength(2);
  });
});
