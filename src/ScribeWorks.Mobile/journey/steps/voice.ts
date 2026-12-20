import agentsPage from '../../../contracts/agents/agents-page-empty.json';
import phoneOff from '../../../contracts/voice-profiles/phone-voice-profile-off.json';
import pageOff from '../../../contracts/voice-profiles/voice-profile-page-off.json';
import webhooksSummary from '../../../contracts/webhooks/summary.json';
import { expectShape } from '../shape';
import { MissingInput } from '../skipped';
import type { Step } from '../Step';
import { voiceErrorCode } from '../../src/core/voice/voiceErrorCode';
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

const signRequest = {
  version: 'shared-1',
  agreed: true,
  livesOutside: true,
  signedName: 'Journey Person',
  locale: null,
  client: 'journey',
};

// The two calls for being named in colleagues' recordings, against a server with voice profiles off: both are refused with
// voice_profiles_off. An older server doesn't have them, so there the app's calls end in a plain refusal and nothing else.
export const sharedVoiceStep: Step = {
  name: 'shared voice',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    await expectRefusedWithCode('signing for shared matching', () =>
      context.clients.voiceProfile.signShared(signRequest),
    );
    await expectRefusedWithCode('going back to my recordings only', () =>
      context.clients.voiceProfile.ownOnly(false),
    );
  },
  async olderServer(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    await expectRefusedAsMissing('signing for shared matching on an older server', () =>
      context.clients.voiceProfile.signShared(signRequest),
    );
    await expectRefusedAsMissing('going back to my recordings only on an older server', () =>
      context.clients.voiceProfile.ownOnly(false),
    );
  },
};

async function expectRefusedWithCode(what: string, call: () => Promise<unknown>): Promise<void> {
  try {
    await call();
  } catch (error) {
    const code = voiceErrorCode(error);
    if (code === 'voice_profiles_off') return;
    throw new Error(`${what} was refused with ${code ?? 'no code'}, expected voice_profiles_off`, {
      cause: error,
    });
  }
  throw new Error(`${what} was accepted, expected a refusal with voice_profiles_off`);
}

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

// An older server has no such route: a 404, or a 405 where the path exists for another verb.
async function expectRefusedAsMissing(what: string, call: () => Promise<unknown>): Promise<void> {
  try {
    await call();
  } catch (error) {
    const status = (error as { status?: number }).status;
    if (status === 404 || status === 405) return;
    throw new Error(`${what} was refused with ${status ?? 'no status'}, expected 404 or 405`, {
      cause: error,
    });
  }
  throw new Error(`${what} was accepted, expected a refusal with 404 or 405`);
}
