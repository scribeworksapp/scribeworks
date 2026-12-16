import type {
  CreateRecordingRequest,
  PhoneSpeakersBlock,
} from '../../src/core/upload/RecordingsApi';
import type { Segment } from '../../src/core/recordings/types';

const RECORDED_AT = '2026-12-05T07:15:00+07:00';

const base = (externalId: string, title: string, segments: Segment[]): CreateRecordingRequest => ({
  sourceKind: 'file',
  sourceName: 'Journey',
  externalId,
  title,
  recordedAt: RECORDED_AT,
  durationMs: segments[segments.length - 1]!.endMs,
  phoneName: 'Journey phone',
  language: 'en',
  engine: 'whisper-small',
  segments,
  sendToWebhooks: true,
});

const block = (
  turns: PhoneSpeakersBlock['turns'],
  names: PhoneSpeakersBlock['names'],
): PhoneSpeakersBlock => ({
  engine: 'pyannote-segmentation-3.0',
  expected: null,
  count: new Set(turns.map((t) => t.speaker)).size,
  names,
  turns,
  owner: null,
});

// The plainest valid recording: no speakers, no languages, no marks.
export function plainRecording(externalId: string): CreateRecordingRequest {
  return base(externalId, 'Journey: the plainest recording', [
    { startMs: 0, endMs: 2000, text: 'This is the first line of the journey.' },
    { startMs: 2000, endMs: 4500, text: 'This is the second line.' },
    { startMs: 4500, endMs: 6000, text: 'And a third.' },
  ]);
}

// The audio that goes with plainRecording: about as long as the recording says, small enough to be quick.
export const PLAIN_AUDIO_MS = 600;

// Two people talk at once between 2000 and 3000 ms. Build 46 sent turns like these and the server refused them.
export function overlappingRecording(externalId: string): CreateRecordingRequest {
  const turns = [
    { startMs: 0, endMs: 3000, speaker: 1 },
    { startMs: 2000, endMs: 5000, speaker: 2 },
  ];
  return {
    ...base(externalId, 'Journey: overlapping speakers', [
      { startMs: 0, endMs: 3000, text: 'I was just saying that we should start.', speaker: 1 },
      { startMs: 2000, endMs: 5000, text: 'Yes, and I agree with that.', speaker: 2 },
    ]),
    speakers: block(turns, []),
  };
}

// Exactly 200 UTF-16 units (the server's limit), made of Thai and emoji.
export const AWKWARD_TITLE = `Journey ${'ก'.repeat(100)}${'😀'.repeat(46)}`;

// Thai, emoji, a long title, bookmarks, language spans and a line with no speaker.
export function awkwardRecording(externalId: string): CreateRecordingRequest {
  return {
    ...base(externalId, AWKWARD_TITLE, [
      { startMs: 0, endMs: 4000, text: 'สวัสดีทุกคน เรามาเริ่มประชุมกันเลย', language: 'th', speaker: 1 },
      {
        startMs: 4000,
        endMs: 8000,
        text: 'First, a plan 📋 with “curly quotes”, emoji 😀🎉 and tabs\tin it.',
        language: 'en',
        speaker: 2,
      },
      {
        startMs: 8000,
        endMs: 11000,
        text: 'A line nobody was heard saying.',
        language: 'en',
        speaker: null,
      },
    ]),
    bookmarksMs: [4000, 8000],
    languages: [
      { fromMs: 0, codes: ['en', 'th'] },
      { fromMs: 8000, codes: ['en'] },
    ],
    speakers: block(
      [
        { startMs: 0, endMs: 4000, speaker: 1 },
        { startMs: 4000, endMs: 8000, speaker: 2 },
      ],
      [],
    ),
  };
}

export const SPEAKER_NAME = 'Journey Speaker';

// Two phone speakers whose turns do not overlap. Uploaded without audio, so the server leaves the speakers alone.
export function speakersRecording(externalId: string): CreateRecordingRequest {
  return {
    ...base(externalId, 'Journey: two speakers', [
      { startMs: 0, endMs: 4000, text: 'Shall we begin with the budget?', speaker: 1 },
      { startMs: 4000, endMs: 9000, text: 'Yes, the budget first and then the plan.', speaker: 2 },
      { startMs: 9000, endMs: 12000, text: 'Good, I have the figures here.', speaker: 1 },
    ]),
    speakers: speakersBlock(),
  };
}

export function speakersBlock(): PhoneSpeakersBlock {
  return block(
    [
      { startMs: 0, endMs: 4000, speaker: 1 },
      { startMs: 4000, endMs: 9000, speaker: 2 },
      { startMs: 9000, endMs: 12000, speaker: 1 },
    ],
    [],
  );
}

// The same lines with the second one reworded, as a better transcription would give them.
export function replacementSegments(): Segment[] {
  return [
    {
      startMs: 0,
      endMs: 4000,
      text: 'Shall we begin with the budget?',
      language: 'en',
      speaker: 1,
    },
    {
      startMs: 4000,
      endMs: 9000,
      text: 'Yes, the budget first, then the plan.',
      language: 'en',
      speaker: 2,
    },
    {
      startMs: 9000,
      endMs: 12000,
      text: 'Good, I have the figures here.',
      language: 'en',
      speaker: 1,
    },
  ];
}
