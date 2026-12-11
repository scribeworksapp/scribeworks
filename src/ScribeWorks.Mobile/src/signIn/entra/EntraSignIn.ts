import type { Session } from '../../core/session/SessionStore';

export type EntraConfig = NonNullable<Session['entra']>;

export type EntraTokens = {
  accessToken: string;
  refreshToken: string;
  /** Milliseconds since epoch. */
  expiresAt: number;
};

export type EntraSignInErrorCode = 'cancelled' | 'interaction_required' | 'failed';

export class EntraSignInError extends Error {
  readonly code: EntraSignInErrorCode;

  constructor(code: EntraSignInErrorCode, message?: string) {
    super(message ?? code);
    this.name = 'EntraSignInError';
    this.code = code;
  }
}

export interface EntraSignIn {
  signIn(config: EntraConfig): Promise<EntraTokens>;
  refresh(config: EntraConfig, refreshToken: string): Promise<EntraTokens>;
}
