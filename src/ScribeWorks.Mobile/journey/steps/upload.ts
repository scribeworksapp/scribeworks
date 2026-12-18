import createResponse from '../../../contracts/recordings/create-response.json';
import { makeWav } from '../data/wav';
import { randomId } from '../data/ids';
import { PLAIN_AUDIO_MS, plainRecording } from '../data/recordings';
import { expectShape } from '../shape';
import type { Step } from '../Step';
import { MissingInput } from '../skipped';
import { createAs, expectSame, need, writeTemp } from './support';

// The plainest valid recording, then a short generated WAV as its audio.
export const uploadStep: Step = {
  name: 'upload',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    const externalId = randomId('journey-plain');
    context.ids.set('plainExternal', externalId);
    const id = await createAs(context, 'plain', plainRecording(externalId));
    const file = await writeTemp(context, makeWav(PLAIN_AUDIO_MS));
    await context.clients.recordings.putAudio(id, file, 'audio/wav');
  },
};

// The same external id again is the same recording, not a second one.
export const uploadAgainStep: Step = {
  name: 'upload again',
  async run(context) {
    const id = need(context, 'plain', 'the uploaded recording');
    const externalId = need(context, 'plainExternal', "the first upload's external id");
    const again = await context.clients.recordings.createRecording(plainRecording(externalId));
    expectShape(context.lastReply(), createResponse);
    expectSame('id', again.id, id);
    expectSame('created', again.created, false);
  },
};
