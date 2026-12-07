import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import { cancelInvite, createInvites, reissueInviteLink, setInviteRole } from './adminInvites';
import type { InviteLink, InvitesCreated } from './adminInvitesTypes';

describe('adminInvitesTypes', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('matches golden', async () => {
    const link: InviteLink = { inviteId: '', email: '', url: '', expiresLabel: '' };
    const created: InvitesCreated = {
      links: [link],
      skipped: [{ email: '', reason: 'already_member' }],
    };
    expectMatchesGolden('admin/invite-link.json', link);
    expectMatchesGolden('admin/invites-created.json', created);
    expectMatchesGolden('admin/invite-role-request.json', { role: 'member' });

    restore = stubContract({
      'POST /api/admin/invites': 'admin/invites-created.json',
      'POST /api/admin/invites/i1/link': 'admin/invite-link.json',
      'DELETE /api/admin/invites/i1': { status: 204 },
      'PUT /api/admin/invites/i1/role': { status: 204 },
    });
    const result = await createInvites({ emails: ['a@acme.example'], role: 'member' });
    expect(result.skipped[0].reason).toBe('already_member');
    expect((await reissueInviteLink('i1')).expiresLabel).toBe('12 Dec');
    await expect(cancelInvite('i1')).resolves.toBeUndefined();
    await expect(setInviteRole('i1', 'admin')).resolves.toBeUndefined();
  });
});
