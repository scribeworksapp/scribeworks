// C1: GET /api/auth/options (anonymous).
export type SignupMode = 'approval' | 'invite_only';

export type AuthOptions = { google: boolean; signupMode: SignupMode; allowedDomains: string[] };
