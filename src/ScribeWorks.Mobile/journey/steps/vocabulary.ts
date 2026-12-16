import addResult from '../../../contracts/vocabulary/add-result.json';
import affected from '../../../contracts/vocabulary/affected.json';
import phone from '../../../contracts/vocabulary/phone.json';
import termRow from '../../../contracts/vocabulary/term-row.json';
import { randomWord } from '../data/ids';
import { expectShape } from '../shape';
import { MissingInput } from '../skipped';
import type { Step } from '../Step';
import { expectSame, need } from './support';

export const vocabularyAddStep: Step = {
  name: 'vocabulary add',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    const writeAs = randomWord();
    const heard = randomWord();
    const result = await context.clients.recordings.addTerm({
      list: 'mine',
      writeAs,
      heardAs: [heard],
      note: null,
      source: 'typed',
      fromRecordingId: null,
      cleanUpRecordingIds: [],
    });
    expectShape(context.lastReply(), addResult);
    expectSame('writeAs', result.term.writeAs, writeAs);
    expectSame('heardAs', result.term.heardAs, [heard]);
    context.ids.set('termId', result.term.id);
    context.ids.set('termWriteAs', writeAs);
    context.ids.set('termHeard', heard);
  },
};

export const vocabularyListStep: Step = {
  name: 'vocabulary list',
  async run(context) {
    const id = need(context, 'termId', 'the added term');
    const writeAs = need(context, 'termWriteAs', 'the added term');
    const view = await context.clients.recordings.getPhoneVocabulary();
    expectShape(context.lastReply(), phone);
    const row = view.rows.find((r) => r.id === id);
    expectSame('row writeAs', row?.writeAs, writeAs);
    expectSame('row list', row?.list, 'mine');
    if (!view.hotwords.includes(writeAs)) throw new Error('hotwords lack the added term');
  },
};

export const vocabularyUpdateStep: Step = {
  name: 'vocabulary update',
  async run(context) {
    const id = need(context, 'termId', 'the added term');
    const writeAs = need(context, 'termWriteAs', 'the added term');
    const heard = need(context, 'termHeard', 'the added term');
    const second = randomWord();
    const row = await context.clients.recordings.updateTerm(id, {
      writeAs,
      heardAs: [heard, second],
      note: 'Added by the journey',
    });
    expectShape(context.lastReply(), termRow);
    expectSame('heardAs', row.heardAs, [heard, second]);
    expectSame('note', row.note, 'Added by the journey');
  },
};

export const vocabularyAffectedStep: Step = {
  name: 'vocabulary affected',
  async run(context) {
    const heard = need(context, 'termHeard', 'the added term');
    const view = await context.clients.recordings.getAffected([heard]);
    expectShape(context.lastReply(), affected);
    expectSame('count', view.count, 0);
    expectSame('recordingIds', view.recordingIds, []);
  },
};
