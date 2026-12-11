export const ENTRA_REFRESH_KEY = 'scribeworks.entra.refresh';

export interface EntraTokenStore {
  getRefreshToken(): string | null;
  setRefreshToken(token: string): void | Promise<void>;
  getAccess(): { accessToken: string; expiresAt: number } | null;
  setAccess(access: { accessToken: string; expiresAt: number }): void;
  clear(): Promise<void>;
}
