// C7: GET /api/auth/options (anonymous). Also served at /api/app/auth/options.
export type SignupMode = 'approval' | 'invite_only';

export type AuthMode = 'google' | 'proxy' | 'off';

// Why proxy sign-in refused this request: no identity reached ScribeWorks, or the person's account is disabled.
export type ProxyRefusal = 'no_identity' | 'account_disabled';

export type ProxyOptions = {
  name: string;
  signOutUrl: string | null;
  refused: ProxyRefusal | null;
};

export type AuthOptions = {
  google: boolean;
  signupMode: SignupMode;
  allowedDomains: string[];
  mode: AuthMode;
  // Null unless mode is 'proxy'.
  proxy: ProxyOptions | null;
  // True only while the server's app-store review account is on (SCR-1020): the sign-in page offers an email form.
  password: boolean;
};
