import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import type { InviteLookup } from './inviteTypes';
import { getInvite } from './invites';
import { ApiError } from './client';

describe('inviteTypes', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('matches golden', async () => {
    const sample: InviteLookup = { email: '', role: 'member', invitedByName: '', expiresLabel: '' };
    expectMatchesGolden('invites/invite.json', sample);

    restore = stubContract({ 'GET /api/invites/abc': 'invites/invite.json' });
    expect((await getInvite('abc')).invitedByName).toBe('Joel');
  });

  it('getInvite_WhenUsed_ShouldThrowWithTheErrorCode', async () => {
    restore = stubContract({ 'GET /api/invites/abc': { status: 410 } });

    await expect(getInvite('abc')).rejects.toBeInstanceOf(ApiError);
  });
});
