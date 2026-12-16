import recordingPage from '../../../contracts/recordings/recording-page.json';
import { makeWav } from '../data/wav';
import { PLAIN_AUDIO_MS, plainRecording } from '../data/recordings';
import { expectShape } from '../shape';
import type { JourneyContext, Step } from '../Step';
import { expectSame, need } from './support';

// Reads the first recording back: its title, lines, length, and the audio that was sent.
async function readBack(context: JourneyContext, shape: boolean): Promise<void> {
  const id = need(context, 'plain', 'the uploaded recording');
  const sent = plainRecording('unused');
  const page = await context.clients.recordings.getRecording(id);
  if (shape) expectShape(context.lastReply(), recordingPage);
  expectSame('id', page.id, id);
  expectSame('title', page.title, sent.title);
  expectSame('durationMs', page.durationMs, sent.durationMs);
  expectSame('language', page.language, sent.language);
  expectSame('engine', page.engine, sent.engine);
  expectSame('phoneName', page.phoneName, sent.phoneName);
  expectSame(
    'lines',
    page.segments.map((s) => s.text),
    sent.segments.map((s) => s.text),
  );
  expectSame(
    'line times',
    page.segments.map((s) => [s.startMs, s.endMs]),
    sent.segments.map((s) => [s.startMs, s.endMs]),
  );
  if (!page.audioUrl) throw new Error('audioUrl is empty after the audio was sent');

  const { uri, headers } = context.clients.recordings.audioSource(id);
  const response = await context.ports.fetch(uri, { headers });
  expectSame('audio status', response.status, 200);
  const bytes = new Uint8Array(await response.arrayBuffer());
  const wav = makeWav(PLAIN_AUDIO_MS);
  expectSame('audio length', bytes.length, wav.length);
  expectSame('audio bytes', Buffer.compare(bytes, wav), 0);
}

export const readBackStep: Step = {
  name: 'read back',
  run: (context) => readBack(context, true),
  // An older server's page lacks fields added since (languages, canCorrect, ...), which this build doesn't read here:
  // what the app shows is still checked, the golden's shape is not.
  olderServer: (context) => readBack(context, false),
};
