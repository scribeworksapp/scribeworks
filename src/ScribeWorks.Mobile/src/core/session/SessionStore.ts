import type { Me } from '../upload/RecordingsApi';

export interface Session {
  serverUrl: string;
  // The per-device bearer secret.
  secret: string;
  deviceId: string;
  me: Me;
}

export interface SessionStore {
  // null while signed out.
  get(): Session | null;
  set(session: Session): Promise<void>;
  clear(): Promise<void>;
  subscribe(listener: () => void): () => void;
}
