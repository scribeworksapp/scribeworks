import { known } from '../compat/known';
import type { Me } from '../upload/RecordingsApi';

export const meStates = ['approved', 'pending', 'rejected'] as const;

// `state` is a closed set the server may add to; a value this build doesn't know reads as 'unknown', and an account in
// a state we can't read, or one the admin turned away, is never an admin here.
export function readMe(reply: Me): Me {
  const state = reply.state === null ? null : known(meStates, reply.state);
  return {
    ...reply,
    state,
    isAdmin: state === 'unknown' || state === 'rejected' ? false : reply.isAdmin,
  };
}
