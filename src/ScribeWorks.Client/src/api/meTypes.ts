// C3: GET /api/me. Anonymous allowed, never 401.
export type MeState = 'approved' | 'pending';

export type Me = {
  signedIn: boolean;
  name: string | null;
  email: string | null;
  photoUrl: string | null;
  state: MeState | null;
  isAdmin: boolean;
};

// C3: GET /api/auth/options.
export type AuthOptions = { google: boolean };
