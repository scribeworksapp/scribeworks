import recordingAi from '../../../contracts/ai/recording-ai.json';
import aiSettings from '../../../contracts/ai/settings-not-set-up.json';
import cleanupNotSetUp from '../../../contracts/cleanup/cleanup-not-set-up.json';
import cleanupSettingsNotSetUp from '../../../contracts/cleanup-settings/not-set-up.json';
import summaryNotSetUp from '../../../contracts/summaries/summary-card-not-set-up.json';
import { expectShape } from '../shape';
import { MissingInput } from '../skipped';
import type { Step } from '../Step';
import { expectCardShape, expectRefused, expectSame, need } from './support';

export const cleanupSettingsStep: Step = {
  name: 'clean-up settings',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    const before = await context.clients.recordings.getCleanupSettings();
    expectShape(context.lastReply(), cleanupSettingsNotSetUp);
    expectSame('model state', before.model.state, 'notSetUp');
    const saved = await context.clients.recordings.putCleanupSettings({
      autoCleanUp: false,
      openIn: 'raw',
      defaultMode: 'polished',
    });
    expectShape(context.lastReply(), cleanupSettingsNotSetUp);
    expectSame('autoCleanUp', saved.autoCleanUp, false);
    expectSame('openIn', saved.openIn, 'raw');
    expectSame('defaultMode', saved.defaultMode, 'polished');
    const after = await context.clients.recordings.getCleanupSettings();
    expectSame('saved openIn', after.openIn, 'raw');
  },
};

export const summaryStep: Step = {
  name: 'summary',
  async run(context) {
    const id = need(context, 'speakers', 'the speakers recording');
    const card = await context.clients.recordings.getSummary(id);
    expectCardShape(context.lastReply(), summaryNotSetUp);
    expectSame('state', card.state, 'notSetUp');
  },
};

export const cleanupStep: Step = {
  name: 'clean-up',
  async run(context) {
    const id = need(context, 'speakers', 'the speakers recording');
    const view = await context.clients.recordings.getCleanup(id);
    expectShape(context.lastReply(), cleanupNotSetUp);
    expectSame('state', view.state, 'notSetUp');
    await expectRefused('starting a clean-up', 409, () =>
      context.clients.recordings.startCleanup(id),
    );
  },
};

export const aiStep: Step = {
  name: 'ai',
  async run(context) {
    const id = need(context, 'speakers', 'the speakers recording');
    const settings = await context.clients.ai.getAiSettings();
    expectShape(context.lastReply(), aiSettings);
    expectSame('notSetUp', settings.notSetUp, true);
    const forRecording = await context.clients.ai.getRecordingAi(id);
    expectShape(context.lastReply(), recordingAi);
    expectSame('recording ai tasks', forRecording?.tasks, []);
  },
};
