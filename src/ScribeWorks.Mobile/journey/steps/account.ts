import authOptions from '../../../contracts/identity/auth-options.json';
import deviceSessions from '../../../contracts/device-sign-in/device-sessions.json';
import { expectShape } from '../shape';
import { MissingInput } from '../skipped';
import type { Step } from '../Step';
import { expectSame } from './support';

// What the account page reads: how this server signs people in, and the phones signed in to it.
export const accountStep: Step = {
  name: 'account',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    const options = await context.clients.account.options();
    expectShape(context.lastReply(), authOptions);
    if (typeof options.mode !== 'string') throw new Error('options.mode is not a string');

    const { devices } = await context.clients.account.devices();
    expectShape(context.lastReply(), deviceSessions);
    expectSame('devices that are this phone', devices.filter((d) => d.current).length, 1);
  },
};
