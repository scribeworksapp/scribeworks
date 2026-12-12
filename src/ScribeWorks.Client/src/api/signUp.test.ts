import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import { ApiError } from './client';
import { getSignUp, setSignUp } from './signUp';
import type { SignUpRequest, SignUpSettings } from './signUpTypes';

describe('signUp', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('matches golden', async () => {
    const view: SignUpSettings = {
      mode: 'approval',
      allowedDomains: [''],
      modeLocked: false,
      domainsLocked: true,
    };
    expectMatchesGolden('identity/sign-up-settings.json', view);
    const request: SignUpRequest = { mode: 'invite_only', allowedDomains: [''] };
    expectMatchesGolden('identity/sign-up-settings-request.json', request);

    restore = stubContract({
      'GET /api/admin/sign-up': 'identity/sign-up-settings.json',
      'PUT /api/admin/sign-up': 'identity/sign-up-settings.json',
    });
    expect((await getSignUp()).domainsLocked).toBe(true);
    expect((await setSignUp(request)).mode).toBe('approval');
  });

  it('reads the error codes and the field from the golden error bodies', async () => {
    const request: SignUpRequest = { mode: 'approval', allowedDomains: ['x'] };
    restore = stubContract({
      'PUT /api/admin/sign-up': { status: 400, file: 'setup/error-invalid_domain.json' },
    });
    await expect(setSignUp(request)).rejects.toMatchObject({
      message: 'invalid_domain',
      status: 400,
      field: 'allowedDomains',
    });
    restore();
    restore = stubContract({
      'PUT /api/admin/sign-up': { status: 409, file: 'setup/error-locked_by_environment.json' },
    });
    const e = await setSignUp(request).catch((x: unknown) => x);
    expect(e).toBeInstanceOf(ApiError);
    expect((e as ApiError).message).toBe('locked_by_environment');
  });
});
