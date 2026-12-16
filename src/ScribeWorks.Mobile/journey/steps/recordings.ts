import recordingPage from '../../../contracts/recordings/recording-page.json';
import { randomId } from '../data/ids';
import { AWKWARD_TITLE, awkwardRecording, overlappingRecording } from '../data/recordings';
import { expectShape } from '../shape';
import { MissingInput } from '../skipped';
import type { Step } from '../Step';
import { createAs, expectSame } from './support';

// The rule #117 relaxed, and the one that stopped uploads from build 46: speaker turns may overlap.
export const overlappingSpeakersStep: Step = {
  name: 'overlapping speakers',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    const sent = overlappingRecording(randomId('journey-overlap'));
    const id = await createAs(context, 'overlap', sent);
    const page = await context.clients.recordings.getRecording(id);
    expectShape(context.lastReply(), recordingPage);
    expectSame('title', page.title, sent.title);
    expectSame(
      'lines',
      page.segments.map((s) => s.text),
      sent.segments.map((s) => s.text),
    );
    expectSame('speakers found', page.speakers.peopleCount, 2);
  },
};

// Thai, emoji, a 200-character title, bookmarks, language spans and a line with no speaker.
export const awkwardTextStep: Step = {
  name: 'awkward text',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    const sent = awkwardRecording(randomId('journey-awkward'));
    const id = await createAs(context, 'awkward', sent);
    const page = await context.clients.recordings.getRecording(id);
    expectShape(context.lastReply(), recordingPage);
    expectSame('title', page.title, AWKWARD_TITLE);
    expectSame(
      'lines',
      page.segments.map((s) => s.text),
      sent.segments.map((s) => s.text),
    );
    expectSame('line with no speaker', page.segments[2]?.speakerId, null);
    expectSame('languages', page.languages?.spans.length, 2);
  },
};
