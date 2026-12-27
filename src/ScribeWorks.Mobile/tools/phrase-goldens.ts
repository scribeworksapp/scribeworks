// Writes the goldens that prove the server's C# port of the phone's phrase rules equal to them. It runs the phone's own
// code (phraseSegmenter, phraseGain, phraseLevel, noiseLines, thinRetry, afterDecode) on synthetic input and records what
// it did. The C# tests read the files; nothing in them is written by hand or taken from C#.
//
//   cd src/ScribeWorks.Mobile && node --import ./tools/ts-resolve.mjs tools/phrase-goldens.ts
//
// Inputs are recipes (seeded hiss, silence) that the C# side rebuilds with the same integer and IEEE double maths, plus one
// scenario whose samples are stored, because Math.sin is not bit-identical across runtimes.
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAfterDecode } from '../src/transcribe/afterDecode';
import { isNoiseLine } from '../src/speech/noiseLines';
import { phraseGain } from '../src/speech/phraseGain';
import { phraseLevelDb } from '../src/speech/phraseLevel';
import { createPhraseSegmenter } from '../src/speech/phraseSegmenter';
import { decodeWithRetry } from '../src/speech/thinRetry';
import type { Segment } from '../src/core/recordings/types';
import type { Decoded, Phrase } from '../src/speech/types';

const OUT = resolve(
  dirname(fileURLToPath(import.meta.url)),
  '../../ScribeWorks.WebApi.Tests/Transcription/Cutting/goldens',
);

type Part = { kind: 'hiss'; ms: number; amp: number; seed: number } | { kind: 'zeros'; ms: number };

// The same generator as test-support/synthetic.ts hiss(): a 32-bit linear congruential generator.
function hiss(ms: number, amplitude: number, seed: number): Float32Array {
  const out = new Float32Array((ms * 16000) / 1000);
  let state = seed;
  for (let i = 0; i < out.length; i++) {
    state = (state * 1664525 + 1013904223) >>> 0;
    out[i] = amplitude * ((state / 0xffffffff) * 2 - 1);
  }
  return out;
}

function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const part of parts) {
    out.set(part, at);
    at += part.length;
  }
  return out;
}

// Speech-like, as test-support/synthetic.ts speech(): a 220 Hz carrier under a 2.5 Hz syllable envelope.
function speech(ms: number, amplitude = 0.2): Float32Array {
  const out = new Float32Array((ms * 16000) / 1000);
  for (let i = 0; i < out.length; i++) {
    const envelope = 0.1 + 0.9 * Math.abs(Math.sin((Math.PI * 2.5 * i) / 16000));
    out[i] = amplitude * envelope * Math.sin((2 * Math.PI * 220 * i) / 16000);
  }
  return out;
}

function build(parts: Part[]): Float32Array {
  return concat(
    ...parts.map((p) =>
      p.kind === 'hiss' ? hiss(p.ms, p.amp, p.seed) : new Float32Array((p.ms * 16000) / 1000),
    ),
  );
}

let seeds = 1;
const room = (ms: number, amp = 0.002): Part => ({ kind: 'hiss', ms, amp, seed: seeds++ });
const loud = (ms: number, amp = 0.25): Part => ({ kind: 'hiss', ms, amp, seed: seeds++ });
const zeros = (ms: number): Part => ({ kind: 'zeros', ms });
// Loud, then less loud every 100 ms, so the room level stays low and a phrase can run on past the cap.
function wobble(ms: number): Part[] {
  const out: Part[] = [];
  for (let at = 0; at < ms; at += 200) out.push(loud(100, 0.3), loud(100, 0.1));
  return out;
}

const sum = (samples: ArrayLike<number>) => {
  let total = 0;
  for (let i = 0; i < samples.length; i++) total += samples[i]!;
  return total;
};

function f32b64(samples: Float32Array): string {
  return Buffer.from(samples.buffer, samples.byteOffset, samples.byteLength).toString('base64');
}

interface PhraseOut {
  startMs: number;
  endMs: number;
  length: number;
  sum: number;
}

function cut(samples: Float32Array, fromMs: number, chunk: number): PhraseOut[] {
  const out: PhraseOut[] = [];
  const segmenter = createPhraseSegmenter(fromMs, (p: Phrase) =>
    out.push({
      startMs: p.startedAtMs,
      endMs: p.endedAtMs,
      length: p.samples.length,
      sum: sum(p.samples),
    }),
  );
  for (let at = 0; at < samples.length; at += chunk)
    segmenter.push(samples.subarray(at, Math.min(samples.length, at + chunk)));
  segmenter.flush();
  return out;
}

// ---- the segmenter

interface SegmentScenario {
  name: string;
  fromMs: number;
  parts?: Part[];
  samples?: string; // base64 of little-endian float32
  phrases: PhraseOut[];
}

const segmenterScenarios: { name: string; fromMs: number; parts?: Part[]; audio?: Float32Array }[] =
  [
    {
      name: 'speech bursts: short gaps join, long gaps split',
      fromMs: 0,
      parts: [
        room(2000),
        loud(800),
        room(500),
        loud(900),
        room(1500),
        loud(700),
        room(400),
        loud(600),
        room(400),
        loud(1200),
        room(2500),
        loud(300),
        room(2000),
      ],
    },
    {
      name: 'gaps around the merge limit',
      fromMs: 0,
      parts: [
        room(2000),
        loud(600),
        room(1450),
        loud(600),
        room(1500),
        loud(600),
        room(1540),
        loud(600),
        room(1600),
        loud(600),
        room(1700),
        loud(600),
        room(2000),
      ],
    },
    {
      name: 'recording that starts part-way in',
      fromMs: 12340,
      parts: [room(1500), loud(1000), room(1200), loud(1500), room(1500)],
    },
    {
      name: 'long speech over the 15 s cap',
      fromMs: 0,
      parts: [room(1500), ...wobble(17000), room(1500), ...wobble(34000), room(2000)],
    },
    {
      name: 'long speech with no pause, ending at the end of the audio',
      fromMs: 0,
      parts: [room(1000), ...wobble(16000)],
    },
    {
      name: 'digital silence',
      fromMs: 0,
      parts: [zeros(5000), loud(900), zeros(5000), loud(900), zeros(1200), loud(600), zeros(3000)],
    },
    {
      name: 'only digital silence',
      fromMs: 0,
      parts: [zeros(4000)],
    },
    {
      name: 'a join that would pass the cap is refused',
      fromMs: 0,
      parts: [room(1500), ...wobble(8000), room(700), ...wobble(8000), room(2500)],
    },
    {
      name: 'a join that just fits the cap',
      fromMs: 0,
      parts: [room(1500), ...wobble(7000), room(800), ...wobble(6600), room(2500)],
    },
    {
      name: 'a pause shorter than the trailing silence stays in the phrase',
      fromMs: 0,
      parts: [room(1500), loud(700), room(200), loud(700), room(240), loud(500), room(2000)],
    },
    {
      name: 'a loud blip under three frames is not speech',
      fromMs: 0,
      parts: [room(2000), loud(40), room(2000), loud(60), room(2000)],
    },
    {
      name: 'speech from the synthetic speech envelope',
      fromMs: 500,
      audio: concat(
        new Float32Array(8000).fill(0),
        speech(500),
        hiss(1000, 0.001, 77),
        speech(400, 0.3),
        hiss(1000, 0.001, 78),
        speech(400, 0.1),
        hiss(900, 0.001, 79),
      ),
    },
  ];

const segmenterGoldens: SegmentScenario[] = segmenterScenarios.map((s) => {
  const audio = s.audio ?? build(s.parts!);
  const phrases = cut(audio, s.fromMs, 16000);
  for (const chunk of [1, 4000, 320, 1000]) {
    const again = cut(audio, s.fromMs, chunk);
    if (JSON.stringify(again) !== JSON.stringify(phrases))
      throw new Error(`the phone's own segmenter differs with chunk ${chunk} in "${s.name}"`);
  }
  console.log(`${s.name}: ${phrases.length} phrases`);
  return s.audio
    ? { name: s.name, fromMs: s.fromMs, samples: f32b64(audio), phrases }
    : { name: s.name, fromMs: s.fromMs, parts: s.parts!, phrases };
});

// ---- gain and level

const levelInputs: { name: string; parts: Part[] }[] = [
  { name: 'quiet speech is raised', parts: [loud(2000, 0.01)] },
  { name: 'loud speech is left alone', parts: [loud(2000, 0.9)] },
  { name: 'moderate speech under the target is raised a little', parts: [loud(1500, 0.08)] },
  { name: 'very quiet speech is capped by the peak', parts: [loud(1000, 0.0005), loud(20, 0.9)] },
  { name: 'silence', parts: [zeros(1000)] },
  { name: 'less than a frame', parts: [loud(10, 0.01)] },
  { name: 'exactly one frame', parts: [loud(20, 0.01)] },
  { name: 'a frame and a bit', parts: [loud(30, 0.02)] },
  { name: 'pauses inside speech', parts: [loud(600, 0.02), zeros(300), loud(600, 0.05)] },
  { name: 'two frames', parts: [loud(40, 0.03)] },
];

const levelGoldens = levelInputs.map((s) => {
  const audio = build(s.parts);
  const raised = phraseGain(audio);
  return {
    name: s.name,
    parts: s.parts,
    raised: raised !== audio,
    raisedSum: sum(raised),
    raisedFirst: raised.length > 0 ? raised[0]! : 0,
    levelDb: phraseLevelDb(audio),
  };
});

// ---- noise lines

const noiseTexts: [string, number | null][] = [
  ['.', null],
  ['...', null],
  ['  ', null],
  ['', null],
  ['♪', null],
  ['-', -20],
  ['[static]', null],
  ['(laughs)', -20],
  ['[music playing]', null],
  ['(saw buzzing', null],
  ['(a b c d', null],
  ['(a b c d e', null],
  ['[a] b', null],
  ['[', null],
  ['(', null],
  ['(nested (one))', null],
  ['Thank you.', null],
  ['Thank you.', -40],
  ['Thank you.', -36],
  ['Thank you.', -35.9],
  ['Thank you.', -20],
  ['Thank you so much!', -50],
  ['Thanks for watching!', -50],
  ['Bye-bye', -50],
  ['Bye.', -37],
  ['Bye bye bye', -50],
  ["Thank you, I'm fine.", -50],
  ['THANK YOU', -90],
  ['Hello there.', null],
  ['Hello there.', -60],
  ['123', null],
  ['ขอบคุณ', -50],
  ['谢谢', -50],
  ['Thank you', Number.NEGATIVE_INFINITY],
  ['  [static]  ', null],
  ['Yes (laughs)', null],
];
const noiseGoldens = noiseTexts.map(([text, levelDb]) => ({
  text,
  levelDb: levelDb === Number.NEGATIVE_INFINITY ? -1000 : levelDb,
  noise: isNoiseLine(text, levelDb),
}));

// ---- the thin-result retry

// A scripted engine: the first call (the whole phrase) returns longWords words; later calls (the thirds) return
// partWords words each (for Parakeet, the second call is its second try); when partText is set, the first third returns it and the others nothing. The calls are recorded so the C# side checks what it was asked to decode.
interface RetryScenario {
  name: string;
  parts: Part[];
  modelId: string;
  longWords: number;
  partWords: number;
  partText?: string;
  language: string;
}
const retryScenarios: RetryScenario[] = [
  {
    name: 'thin whisper phrase, the thirds say more',
    parts: [loud(4000, 0.2), room(1000)],
    modelId: 'whisper-small',
    longWords: 2,
    partWords: 3,
    language: 'en',
  },
  {
    name: 'thin whisper phrase, the thirds say no more',
    parts: [loud(4000, 0.2), room(1000)],
    modelId: 'whisper-small',
    longWords: 5,
    partWords: 1,
    language: 'en',
  },
  {
    name: 'thin whisper phrase, the thirds are a label',
    parts: [loud(4000, 0.2), room(1000)],
    modelId: 'whisper-small',
    longWords: 1,
    partWords: 0,
    partText: '[music playing]',
    language: 'en',
  },
  {
    name: 'thin whisper phrase, the thirds are a silence phrase',
    parts: [loud(4000, 0.2), room(1000)],
    modelId: 'whisper-small',
    longWords: 1,
    partWords: 0,
    partText: 'Thank you very much.',
    language: 'en',
  },
  {
    name: 'thin whisper phrase in a script without spaces',
    parts: [loud(4000, 0.2), room(1000)],
    modelId: 'whisper-small',
    longWords: 1,
    partWords: 0,
    partText: 'วันนี้อากาศดีมากเราไปเดินเล่นกัน',
    language: 'th',
  },
  {
    name: 'thin phrase on a model that is not whisper',
    parts: [loud(4000, 0.2), room(1000)],
    modelId: 'gigaspeech2-thai',
    longWords: 1,
    partWords: 4,
    language: 'en',
  },
  {
    name: 'phrase with enough words is not retried',
    parts: [loud(4000, 0.2), room(1000)],
    modelId: 'whisper-small',
    longWords: 6,
    partWords: 9,
    language: 'en',
  },
  {
    name: 'phrase with under two seconds of voice is not retried',
    parts: [loud(1500, 0.2), room(3000)],
    modelId: 'whisper-small',
    longWords: 0,
    partWords: 9,
    language: 'en',
  },
  {
    name: 'quiet phrase, decoded after gain',
    parts: [loud(3000, 0.01), room(500, 0.0001)],
    modelId: 'whisper-large-v3',
    longWords: 1,
    partWords: 2,
    language: 'th',
  },
  {
    name: 'the thirds are all empty',
    parts: [loud(4000, 0.2), room(1000)],
    modelId: 'whisper-small',
    longWords: 1,
    partWords: 0,
    language: 'en',
  },
  {
    name: 'empty parakeet phrase, the second try has words',
    parts: [loud(3000, 0.2), room(1000)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 0,
    partWords: 4,
    language: 'en',
  },
  {
    name: 'empty phrase on the server parakeet id',
    parts: [loud(3000, 0.2), room(1000)],
    modelId: 'parakeet-tdt-0.6b-v3-int8',
    longWords: 0,
    partWords: 4,
    language: 'en',
  },
  {
    name: 'parakeet phrase with one letter is retried',
    parts: [loud(3000, 0.2), room(1000)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 1,
    partWords: 4,
    language: 'en',
  },
  {
    name: 'parakeet phrase with two letters is not retried',
    parts: [loud(3000, 0.2), room(1000)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 2,
    partWords: 4,
    language: 'en',
  },
  {
    name: 'empty parakeet phrase with under a second of voice is not retried',
    parts: [loud(800, 0.2), room(3000)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 0,
    partWords: 4,
    language: 'en',
  },
  {
    name: 'parakeet second try is empty, the first result stands',
    parts: [loud(3000, 0.2), room(1000)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 1,
    partWords: 0,
    language: 'en',
  },
  {
    name: 'parakeet second try is one letter, the first result stands',
    parts: [loud(3000, 0.2), room(1000)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 0,
    partWords: 1,
    language: 'en',
  },
  {
    name: 'parakeet second try is a label',
    parts: [loud(3000, 0.2), room(1000)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 0,
    partWords: 0,
    partText: '[music playing]',
    language: 'en',
  },
  {
    name: 'parakeet second try thanks, on a quiet phrase raised by gain',
    parts: [loud(2000, 0.01), room(1000, 0.0005)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 0,
    partWords: 0,
    partText: 'Thank you.',
    language: 'en',
  },
  {
    name: 'parakeet second try thanks, on a loud phrase',
    parts: [loud(3000, 0.2), room(1000)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 0,
    partWords: 0,
    partText: 'Thank you.',
    language: 'en',
  },
  {
    name: 'short parakeet phrase is filled up to eight seconds',
    parts: [loud(1500, 0.2), room(500)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 0,
    partWords: 4,
    language: 'en',
  },
  {
    name: 'parakeet phrase over four seconds gets two seconds each side',
    parts: [loud(5000, 0.2), room(1000)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 0,
    partWords: 4,
    language: 'en',
  },
  {
    name: 'quiet parakeet phrase, silence around the raised samples',
    parts: [loud(3000, 0.01), room(500, 0.0001)],
    modelId: 'parakeet-tdt-0.6b-int8',
    longWords: 0,
    partWords: 2,
    language: 'en',
  },
];

const wordsOf = (n: number) => Array.from({ length: n }, () => 'w').join(' ');

const retryGoldens = [];
for (const s of retryScenarios) {
  const raw = build(s.parts);
  const gained = phraseGain(raw);
  const calls: { length: number; first: number; sum: number }[] = [];
  const decode = async (samples: Float32Array): Promise<Decoded> => {
    const n = calls.length;
    calls.push({
      length: samples.length,
      first: samples.length ? samples[0]! : 0,
      sum: sum(samples),
    });
    const partText = n === 1 ? s.partText : s.partText && '';
    const text = n === 0 ? wordsOf(s.longWords) : (partText ?? wordsOf(s.partWords));
    return { text, language: s.language, ms: 10 };
  };
  const result = await decodeWithRetry(decode, raw, gained, s.modelId);
  retryGoldens.push({
    ...s,
    gainRaised: gained !== raw,
    calls,
    text: result.text,
    language: result.language,
  });
}

// ---- after decode: noise lines dropped, the rest joined

type Op =
  | {
      op: 'push';
      startMs: number;
      endMs: number;
      text: string;
      language?: string;
      levelDb: number | null;
    }
  | { op: 'flush' };
const L = (
  startMs: number,
  endMs: number,
  text: string,
  language?: string,
  levelDb: number | null = -20,
): Op => ({ op: 'push', startMs, endMs, text, ...(language ? { language } : {}), levelDb });

const afterScenarios: { name: string; ops: Op[] }[] = [
  {
    name: 'Whisper bare full stop before a lowercase piece is joined and loses the stop',
    ops: [
      L(0, 15000, 'We went to the shop and bought.', 'en'),
      L(15000, 20000, 'some bread today.', 'en'),
      { op: 'flush' },
    ],
  },
  {
    name: 'a finished sentence is not joined',
    ops: [L(0, 3000, 'It is done.', 'en'), L(3200, 5000, 'Next one', 'en'), { op: 'flush' }],
  },
  {
    name: 'pieces with no language are joined',
    ops: [L(0, 3000, 'and then we'), L(3200, 5000, 'carried on'), { op: 'flush' }],
  },
  {
    name: 'a sentence that stops mid-way is joined',
    ops: [
      L(0, 3000, 'and then we', 'en'),
      L(3500, 5000, 'carried on', 'en'),
      L(5200, 6000, 'to the end.', 'en'),
      { op: 'flush' },
    ],
  },
  {
    name: 'a gap of a second or more splits',
    ops: [
      L(0, 3000, 'and then we', 'en'),
      L(4000, 5000, 'carried on', 'en'),
      L(5999, 6500, 'again', 'en'),
      { op: 'flush' },
    ],
  },
  {
    name: 'a line over 30 seconds splits',
    ops: [
      L(0, 14000, 'one two', 'en'),
      L(14200, 29000, 'three four', 'en'),
      L(29200, 30000, 'five', 'en'),
      L(30000, 31000, 'six', 'en'),
      { op: 'flush' },
    ],
  },
  {
    name: 'different languages stay apart, an unknown one joins',
    ops: [
      L(0, 1000, 'bonjour et', 'fr'),
      L(1100, 2000, 'hello', 'en'),
      L(2100, 3000, 'there and', 'en'),
      L(3100, 4000, 'more'),
      L(4100, 5000, 'again', 'en'),
      { op: 'flush' },
    ],
  },
  {
    name: 'the held line takes the language the next piece heard',
    ops: [
      L(0, 1000, 'one two'),
      L(1100, 2000, 'three', 'de'),
      L(2100, 3000, 'four', 'de'),
      { op: 'flush' },
    ],
  },
  {
    name: 'noise lines are dropped and do not break a join',
    ops: [
      L(0, 1000, 'and so', 'en'),
      L(1000, 1500, '[static]', 'en'),
      L(1500, 1600, '.', 'en'),
      L(1600, 2500, 'on we go', 'en'),
      L(2600, 3000, 'Thank you.', 'en', -45),
      L(3100, 3500, 'Thank you.', 'en', -10),
      { op: 'flush' },
    ],
  },
  {
    name: 'nothing joins across a flush',
    ops: [
      L(0, 1000, 'and so', 'en'),
      { op: 'flush' },
      L(1100, 2000, 'on we go', 'en'),
      { op: 'flush' },
      { op: 'flush' },
    ],
  },
  {
    name: 'closing quotes and brackets after the sentence end',
    ops: [
      L(0, 1000, 'He said "stop."', 'en'),
      L(1100, 2000, 'then left', 'en'),
      L(2100, 3000, '(it ended!)', 'en'),
      L(3100, 4000, 'again', 'en'),
      L(4100, 5000, 'ok…', 'en'),
      L(5100, 6000, 'x', 'en'),
      { op: 'flush' },
    ],
  },
  {
    name: 'sentence ends in other scripts',
    ops: [
      L(0, 1000, '今日は天気です。', 'ja'),
      L(1100, 2000, 'そして', 'ja'),
      L(2100, 3000, 'ขอบคุณครับ', 'th'),
      L(3100, 4000, 'อีกครั้ง', 'th'),
      L(4100, 5000, 'Qué?', 'es'),
      L(5100, 6000, 'sí', 'es'),
      { op: 'flush' },
    ],
  },
  {
    name: 'a full stop after a full stop is not a bare one',
    ops: [
      L(0, 1000, 'Wait..', 'en'),
      L(1100, 2000, 'what', 'en'),
      L(2100, 3000, 'ok.', 'en'),
      L(3050, 4000, 'Yes', 'en'),
      { op: 'flush' },
    ],
  },
  {
    name: 'a lowercase start after a bare stop with leading space',
    ops: [L(0, 1000, 'one.', 'en'), L(1000, 2000, '  two', 'en'), { op: 'flush' }],
  },
];

const afterGoldens = afterScenarios.map((s) => {
  const lines: Segment[] = [];
  const after = createAfterDecode((segment) => lines.push(segment));
  for (const op of s.ops) {
    if (op.op === 'flush') after.flush();
    else {
      const segment: Segment = { startMs: op.startMs, endMs: op.endMs, text: op.text };
      if (op.language) segment.language = op.language;
      after.push({ segment, levelDb: op.levelDb });
    }
  }
  after.flush();
  return {
    name: s.name,
    ops: s.ops,
    lines: lines.map((l) => ({
      startMs: l.startMs,
      endMs: l.endMs,
      text: l.text,
      language: l.language ?? null,
    })),
  };
});

mkdirSync(OUT, { recursive: true });
const write = (name: string, value: unknown) =>
  writeFileSync(resolve(OUT, name), `${JSON.stringify(value, null, 1)}\n`);
write('segmenter.json', segmenterGoldens);
write('rules.json', { levels: levelGoldens, noise: noiseGoldens, retries: retryGoldens });
write('afterDecode.json', afterGoldens);
console.log(`wrote goldens to ${OUT}`);
