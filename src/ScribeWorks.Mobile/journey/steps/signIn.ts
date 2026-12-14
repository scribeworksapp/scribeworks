import { exchangeCode } from '../../src/signIn/exchange';
import exchangeResponse from '../../../contracts/device-sign-in/exchange-response.json';
import { expectShape } from '../shape';
import type { Step } from '../Step';

// Trades the code for this phone's session, as the app does when the browser hands it back.
export const signInStep: Step = {
  name: 'sign in',
  async run(context) {
    const { server, code, verifier, headers } = context.signIn;
    const session = await exchangeCode(context.ports.fetch, server, code, verifier, headers);
    expectShape(context.lastReply(), exchangeResponse);
    await context.session.set(session);
  },
};
