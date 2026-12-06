// C8: Settings › Sign-in (admins only). Every label is made on the server.
export type SignInMode = 'google' | 'proxy_token' | 'proxy_header' | 'off';

export type SignInModeOption = {
  id: 'google' | 'proxy_token' | 'proxy_header';
  label: string;
  detail: string;
  inUse: boolean;
};

export type SignInGoogle = {
  clientId: string;
  signupMode: 'approval' | 'invite_only';
  allowedDomains: string[];
};

// One proxy setting; value reads "Not set" when there is none. setting is the environment variable.
export type SignInRow = { label: string; value: string; setting: string };

export type SignInProxy = { name: string; rows: SignInRow[]; newPeople: string };

export type SignInFirstAdmin = { email: string; label: string };

export type SignInPassThrough = { path: string; why: string };

// GET /api/admin/sign-in
export type SignInSettings = {
  mode: SignInMode;
  modes: SignInModeOption[];
  // Set in Google mode only, and never holds the secret.
  google: SignInGoogle | null;
  // Set in the two proxy modes only.
  proxy: SignInProxy | null;
  firstAdmin: SignInFirstAdmin | null;
  passThrough: SignInPassThrough[];
};

export type SignInCheckOutcome = 'passed' | 'failed' | 'not_checked';

export type SignInCheckRow = {
  name: string;
  label: string;
  outcome: SignInCheckOutcome;
  detail: string;
};

export type SignInProblem = { title: string; advice: string };

// GET /api/admin/sign-in/check (never cached): what this request carried.
export type SignInCheck = {
  cameFrom: string;
  cameFromTrusted: boolean;
  checks: SignInCheckRow[];
  // The first failed check, or null.
  problem: SignInProblem | null;
  signedInBy: string;
};
