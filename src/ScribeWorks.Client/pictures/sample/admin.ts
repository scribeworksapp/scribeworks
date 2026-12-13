// Sample data for the admin pictures: the people list, sign-in, AI providers, usage, webhooks and storage.
import type { People } from '../../src/api/peopleTypes';
import { PEOPLE } from './people';

// The people page with one open invite, so the Invited filter and the row show.
export const ADMIN_PEOPLE: People = {
  ...PEOPLE,
  counts: { ...PEOPLE.counts, invited: 1 },
  invites: [
    {
      id: '4d2c8e10-6a37-4b59-9c01-aa7e3f5d1001',
      email: 'noor@example.com',
      role: 'member',
      expiresLabel: '10 Dec',
    },
  ],
};
