import me from '../../../contracts/identity/me.json';
import { MissingInput } from '../skipped';
import { expectShape } from '../shape';
import type { Step } from '../Step';

// Reads who this phone is signed in as.
export const meStep: Step = {
  name: 'me',
  async run(context) {
    if (!context.session.get()) throw new MissingInput('a signed-in session');
    await context.clients.recordings.me();
    expectShape(context.lastReply(), me);
  },
};
