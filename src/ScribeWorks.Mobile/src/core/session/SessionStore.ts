import type { Me } from '../upload/RecordingsApi';

export interface EntraConfig {
  tenant: string;
  clientId: string;
  scope: string;
}

export interface Session {
  serverUrl: string;
  // The per-device bearer secret.
  secret: string;
  deviceId: string;
  me: Me;
  /** Present when the server returned Entra app-registration settings in the sign-in redirect (C-E2). */
  entra?: EntraConfig;
}

export interface SessionStore {
  // null while signed out.
  get(): Session | null;
  set(session: Session): Promise<void>;
  clear(): Promise<void>;
  subscribe(listener: () => void): () => void;
}
