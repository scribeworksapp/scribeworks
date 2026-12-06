import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import { consentApi } from './consent';
import type { ConsentDecision, ConsentDecisionRequest, ConsentView } from './consentTypes';

describe('consentTypes', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('matches the goldens', () => {
    const ready: ConsentView = {
      state: 'ready',
      clientName: '',
      clientSite: '',
      returnsTo: '',
      renameRequested: true,
      signInUrl: null,
      signedInAs: { name: '', email: '', photoUrl: null },
      deniedUrl: null,
    };
    const request: ConsentDecisionRequest = { allow: true, rename: true };
    const decision: ConsentDecision = { redirectUrl: '' };
    expectMatchesGolden('agents/consent-ready.json', ready);
    expectMatchesGolden('agents/consent-sign-in.json', ready);
    expectMatchesGolden('agents/consent-waiting.json', ready);
    expectMatchesGolden('agents/consent-agents-off.json', ready);
    expectMatchesGolden('agents/consent-gone.json', ready);
    expectMatchesGolden('agents/consent-decision-request.json', request);
    expectMatchesGolden('agents/consent-decision.json', decision);
  });

  it('reads and decides on the routes the goldens describe', async () => {
    restore = stubContract({
      'GET /api/oauth/consent/r1': 'agents/consent-ready.json',
      'POST /api/oauth/consent/r1': 'agents/consent-decision.json',
    });
    expect((await consentApi.get('r1')).state).toBe('ready');
    expect((await consentApi.decide('r1', { allow: true, rename: true })).redirectUrl).toContain(
      'code=',
    );
  });
});
