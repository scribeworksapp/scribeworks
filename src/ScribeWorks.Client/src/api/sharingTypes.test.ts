import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import { searchPeople, sharingApi } from './sharing';
import type { PeopleSearch, Sharing } from './sharingTypes';

describe('sharingTypes', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('matches golden', async () => {
    const sharing: Sharing = {
      linkScope: 'people',
      publicLinksEnabled: false,
      url: '',
      people: [
        {
          userId: '',
          name: '',
          email: '',
          photoUrl: null,
          level: 'view',
          addedLabel: '',
          openedLabel: null,
        },
      ],
    };
    const search: PeopleSearch = { people: [{ userId: '', name: '', email: '', photoUrl: null }] };
    expectMatchesGolden('sharing/sharing.json', sharing);
    expectMatchesGolden('sharing/people-search.json', search);

    restore = stubContract({
      'GET /api/recordings/r1/sharing': 'sharing/sharing.json',
      'POST /api/recordings/r1/sharing/people': 'sharing/sharing.json',
      'DELETE /api/recordings/r1/sharing/people/u1': 'sharing/sharing.json',
      'PUT /api/recordings/r1/sharing/link': 'sharing/sharing.json',
      'DELETE /api/recordings/r1/sharing': 'sharing/sharing.json',
      'GET /api/people?q=mi': 'sharing/people-search.json',
    });
    expect((await sharingApi.get('r1')).people[0].name).toBe('Mia Chen');
    expect((await sharingApi.addPeople('r1', ['u1'])).linkScope).toBe('people');
    expect((await sharingApi.removePerson('r1', 'u1')).url).toContain('/recordings/');
    expect((await sharingApi.setLinkScope('r1', 'server')).linkScope).toBe('people');
    expect((await sharingApi.stop('r1')).publicLinksEnabled).toBe(false);
    expect((await searchPeople('mi')).people[0].email).toBe('mia.chen@acme.example');
  });
});
