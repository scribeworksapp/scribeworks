export type SignUpMode = 'approval' | 'invite_only';

// GET and PUT /api/admin/sign-up. A locked part is set by the server's environment and refuses a change.
export type SignUpSettings = {
  mode: SignUpMode;
  allowedDomains: string[];
  modeLocked: boolean;
  domainsLocked: boolean;
};

// PUT /api/admin/sign-up. Errors: 409 locked_by_environment; 400 invalid_mode (mode) or invalid_domain (allowedDomains).
export type SignUpRequest = { mode: SignUpMode; allowedDomains: string[] };
