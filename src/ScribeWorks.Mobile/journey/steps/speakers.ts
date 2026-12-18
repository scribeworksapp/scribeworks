import recordingSpeakers from '../../../contracts/speakers/recording-page-speakers-phone.json';
import speakerNames from '../../../contracts/speakers/speaker-names.json';
import recordingPage from '../../../contracts/recordings/recording-page.json';
import { randomId } from '../data/ids';
import {
  SPEAKER_NAME,
  replacementSegments,
  speakersBlock,
  speakersRecording,
} from '../data/recordings';
import { expectShape } from '../shape';
import { MissingInput } from '../skipped';
import type { Step } from '../Step';
import { createAs, expectPageShape, expectSame, need } from './support';

const SPEAKER_LINES = [1, 2, 1];

// One recording, no audio: with audio the server starts its own speaker finding, which refuses writes while it runs.
export const speakersUploadStep: Step = {
  name: 'speakers upload',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    const id = await createAs(context, 'speakers', speakersRecording(randomId('journey-speakers')));
    const found = await context.clients.speakers.get(id);
    expectPageShape(context.lastReply(), recordingSpeakers);
    expectSame('state', found.speakers.state, 'done');
    expectSame('source', found.speakers.source, 'phone');
    expectSame('rows', found.speakers.rows.length, 2);
  },
};

export const phoneSpeakersAgainStep: Step = {
  name: 'phone speakers again',
  async run(context) {
    const id = need(context, 'speakers', 'the speakers recording');
    await context.clients.recordings.putPhoneSpeakers(id, {
      phoneName: 'Journey phone',
      speakers: speakersBlock(),
      segments: SPEAKER_LINES,
    });
    const found = await context.clients.speakers.get(id);
    expectPageShape(context.lastReply(), recordingSpeakers);
    expectSame('state', found.speakers.state, 'done');
    expectSame(
      'lines per speaker',
      found.speakers.rows.map((r) => r.lines),
      [2, 1],
    );
  },
};

export const nameSpeakerStep: Step = {
  name: 'name a speaker',
  async run(context) {
    const id = need(context, 'speakers', 'the speakers recording');
    const before = await context.clients.speakers.get(id);
    const row = before.speakers.rows[0];
    if (!row) throw new MissingInput('a speaker row');
    const after = await context.clients.speakers.name(id, row.id, SPEAKER_NAME);
    expectPageShape(context.lastReply(), recordingSpeakers);
    expectSame('name', after.speakers.rows.find((r) => r.id === row.id)?.name, SPEAKER_NAME);
  },
};

export const speakerNamesStep: Step = {
  name: 'speaker names',
  async run(context) {
    need(context, 'speakers', 'the speakers recording');
    const names = await context.clients.speakers.names(SPEAKER_NAME.slice(0, 7));
    expectShape(context.lastReply(), speakerNames);
    expectSame(
      'suggested names',
      names.map((n) => n.name),
      [SPEAKER_NAME],
    );
  },
};

export const replaceTranscriptStep: Step = {
  name: 'replace transcript',
  async run(context) {
    const id = need(context, 'speakers', 'the speakers recording');
    const segments = replacementSegments();
    await context.clients.recordings.replaceTranscript(id, {
      phoneName: 'Journey phone',
      language: 'en',
      engine: 'whisper-small',
      transcribedAt: '2026-12-05T09:40:00+07:00',
      languages: [{ fromMs: 0, codes: ['en'] }],
      segments,
      speakers: speakersBlock(),
    });
    const page = await context.clients.recordings.getRecording(id);
    expectPageShape(context.lastReply(), recordingPage);
    expectSame(
      'lines',
      page.segments.map((s) => s.text),
      segments.map((s) => s.text),
    );
  },
};
