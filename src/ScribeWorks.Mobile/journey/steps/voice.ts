import agentsPage from '../../../contracts/agents/agents-page-empty.json';
import phoneOff from '../../../contracts/voice-profiles/phone-voice-profile-off.json';
import pageOff from '../../../contracts/voice-profiles/voice-profile-page-off.json';
import webhooksSummary from '../../../contracts/webhooks/summary.json';
import { expectShape } from '../shape';
import { MissingInput } from '../skipped';
import type { Step } from '../Step';
import { expectRefused, expectSame, expectVoicePageShape } from './support';

// A server with the voice profile feature off: the page says so, and the phone's copy has no print.
export const voiceProfileStep: Step = {
  name: 'voice profile',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    const page = await context.clients.voiceProfile.page();
    expectVoicePageShape(context, pageOff);
    expectSame('state', page.state, 'off');
    const phone = await context.clients.voiceProfile.phoneProfile(null);
    expectShape(context.lastReply(), phoneOff);
    expectSame('phone state', phone.state, 'off');
  },
};

export const agentsStep: Step = {
  name: 'agents',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    const page = await context.clients.agents.get();
    expectShape(context.lastReply(), agentsPage);
    expectSame('agents', page.agents, []);
  },
};

export const webhooksStep: Step = {
  name: 'webhooks',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    const summary = await context.clients.webhooks.summary();
    expectShape(context.lastReply(), webhooksSummary);
    expectSame('mine on', summary.mineOn, 0);
  },
};

// Ends this phone's session; the next call is refused.
export const signOutStep: Step = {
  name: 'sign out',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    await context.clients.account.endThisSession();
    await expectRefused('a call after sign out', 401, () => context.clients.recordings.me());
  },
};
