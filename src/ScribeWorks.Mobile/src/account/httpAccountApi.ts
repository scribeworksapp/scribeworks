import { known, type OrUnknown } from '../core/compat/known';
import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import { createRequester, type HttpPorts } from '../upload/httpRecordingsApi';

// GET /api/auth/options: how this server signs people in. The phone reads mode and proxy.
export const signInModes = ['google', 'proxy', 'off'] as const;
export const signupModes = ['approval', 'invite_only'] as const;

export interface AuthOptions {
  mode: OrUnknown<(typeof signInModes)[number]>;
  proxy: { name: string } | null;
  google?: boolean;
  signupMode?: OrUnknown<(typeof signupModes)[number]>;
  allowedDomains?: string[];
  password?: boolean;
}

// One row of GET /api/auth/device-sessions: the phone's own name and the server's signedInLabel, shown as sent.
export interface DeviceSessionRow {
  id: string;
  deviceName: string;
  signedInLabel: string;
  lastUsedLabel: string;
  current: boolean;
  sources: string[];
  recordings: number;
}

export interface DeviceSessions {
  devices: DeviceSessionRow[];
}

// The three account calls the Settings account section makes. Each throws ApiFailure, as the other clients do.
export interface AccountApi {
  options(): Promise<AuthOptions>;
  devices(): Promise<DeviceSessions>;
  endThisSession(): Promise<void>;
}

function readAuthOptions(reply: AuthOptions): AuthOptions {
  return {
    ...reply,
    mode: known(signInModes, reply.mode),
    ...(reply.signupMode === undefined ? {} : { signupMode: known(signupModes, reply.signupMode) }),
  };
}

export function createHttpAccountApi(
  session: SessionStore,
  ports: Pick<HttpPorts, 'fetch'>,
  authHeaders: AuthHeaderSource,
): AccountApi {
  const { send } = createRequester(session, ports, authHeaders);
  return {
    async options() {
      const { body } = await send('/api/auth/options');
      return readAuthOptions(JSON.parse(body) as AuthOptions);
    },
    async devices() {
      const { body } = await send('/api/auth/device-sessions');
      return JSON.parse(body) as DeviceSessions;
    },
    async endThisSession() {
      await send('/api/auth/device-sessions/current', { method: 'DELETE' });
    },
  };
}
