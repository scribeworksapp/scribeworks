// The admin setup calls the phone makes (K6). Only admins may call them; the server answers anyone else with 403.
export interface AdminSetupView {
  aiProvider: {
    show: boolean;
    reason: 'configured' | 'environment' | null;
    providerName: string | null;
  };
  whoCanJoin: { show: boolean; reason: 'configured' | 'environment' | 'not_google' | null };
}

export interface SignUpSettings {
  mode: 'approval' | 'invite_only';
  allowedDomains: string[];
  modeLocked: boolean;
  domainsLocked: boolean;
}

export interface SignUpRequest {
  mode: 'approval' | 'invite_only';
  allowedDomains: string[];
}

export interface QuickSetupRequest {
  kind: 'openrouter' | 'local';
  apiKey: string | null;
  baseUrl: string | null;
  denyDataCollection: boolean;
}

interface QuickSetupPick {
  providerId: string;
  modelId: string;
  label: string;
}

export interface QuickSetupResult {
  provider: { id: string; name: string };
  cleanup: QuickSetupPick;
  summary: QuickSetupPick;
}

export interface AdminSetupApi {
  setup(): Promise<AdminSetupView>;
  signUp(): Promise<SignUpSettings>;
  setSignUp(request: SignUpRequest): Promise<SignUpSettings>;
  quickAiSetup(request: QuickSetupRequest): Promise<QuickSetupResult>;
}

// A 400 or 409 reply of the three admin routes: `code` is the reply's `error`, `field` the request field it names.
// Anything else (offline, 401, 403, 5xx) rejects with an ApiFailure, as the other clients do.
export class AdminSetupError extends Error {
  constructor(
    readonly status: 400 | 409,
    readonly code: string,
    readonly field: string | null,
  ) {
    super(`${code} (${status})`);
    this.name = 'AdminSetupError';
  }
}
