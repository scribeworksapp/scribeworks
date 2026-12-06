import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import { listPeople, setPersonRole } from './people';
import type { People, PersonRow } from './peopleTypes';

describe('peopleTypes', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('matches golden', async () => {
    const person: PersonRow = {
      id: '',
      name: '',
      email: '',
      photoUrl: null,
      role: 'member',
      status: 'waiting',
      recordings: 0,
      joinedLabel: '',
      isYou: false,
    };
    const sample: People = {
      signup: { mode: 'approval', allowedDomains: [] },
      counts: { all: 0, waiting: 0, invited: 0, admins: 0 },
      people: [person],
      invites: [{ id: '', email: '', role: 'member', expiresLabel: '' }],
    };
    expectMatchesGolden('identity/people.json', sample);

    restore = stubContract({
      'GET /api/admin/people': 'identity/people.json',
      'PUT /api/admin/people/p1/role': { status: 204 },
    });
    expect((await listPeople()).counts.waiting).toBe(1);
    await expect(setPersonRole('p1', 'admin')).resolves.toBeUndefined();
  });
});
