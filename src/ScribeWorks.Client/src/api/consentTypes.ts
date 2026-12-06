// C2: the consent page. Anonymous; it answers for whoever is signed in, if anyone.
export type ConsentState = 'ready' | 'signIn' | 'waiting' | 'agentsOff' | 'gone';

export type ConsentPerson = { name: string; email: string; photoUrl: string | null };

// GET /api/oauth/consent/{requestId}. clientName, clientSite and returnsTo are null only in "gone".
export type ConsentView = {
  state: ConsentState;
  clientName: string | null;
  clientSite: string | null;
  returnsTo: string | null;
  renameRequested: boolean;
  // Set in "signIn".
  signInUrl: string | null;
  // Set in "ready" and "waiting".
  signedInAs: ConsentPerson | null;
  // Set in "waiting" and "agentsOff".
  deniedUrl: string | null;
};

// POST /api/oauth/consent/{requestId} (approved person). rename is left out when allow is false.
export type ConsentDecisionRequest = { allow: boolean; rename?: boolean };

// 404 consent_gone, 409 agents_off.
export type ConsentDecision = { redirectUrl: string };
