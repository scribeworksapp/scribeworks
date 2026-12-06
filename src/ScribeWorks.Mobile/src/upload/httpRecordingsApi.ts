import type { SessionStore } from '../core/session/SessionStore';
import {
  ApiFailure,
  type CreateRecordingRequest,
  type Me,
  type RecordingsApi,
  type ServerRecordingPage,
  type SharedRecordingsPage,
} from '../core/upload/RecordingsApi';
import type { SummaryCard } from '../core/summary/types';
import { appUrl } from './appUrl';

export interface FileUploadResult {
  status: number;
  body: string;
}

// The two network edges, so the client runs in Node under Vitest.
export interface HttpPorts {
  fetch: typeof fetch;
  // Streams a file as the raw request body (a recording can be hundreds of MB).
  uploadFile(
    url: string,
    uri: string,
    options: { method: 'PUT'; headers: Record<string, string> },
  ): Promise<FileUploadResult>;
}

function errorCode(body: string): string | null {
  try {
    const parsed: unknown = JSON.parse(body);
    if (parsed && typeof parsed === 'object' && 'error' in parsed) {
      return typeof parsed.error === 'string' ? parsed.error : null;
    }
  } catch {
    // Not JSON: no code.
  }
  return null;
}

// Maps a non-2xx answer to the C6 failure kinds.
export function failureFor(status: number, body: string): ApiFailure {
  const code = errorCode(body);
  if (status === 401) return new ApiFailure('unauthorized', status, 'Signed out');
  if (status === 403 && code === 'pending_approval') {
    return new ApiFailure('pending', status, 'Waiting for approval');
  }
  if (status === 403 && code === 'rejected') {
    return new ApiFailure('rejected', status, 'The server rejected this account');
  }
  const message = code ? `${code} (${status})` : `Request failed (${status})`;
  return new ApiFailure(status >= 500 ? 'server' : 'client', status, message);
}

function offline(): ApiFailure {
  return new ApiFailure('offline', undefined, 'No connection to the server');
}

// The session's server and bearer token, and one request with the C6 failure mapping; shared by the HTTP clients.
export function createRequester(session: SessionStore, ports: Pick<HttpPorts, 'fetch'>) {
  const current = () => {
    const s = session.get();
    if (!s) throw new ApiFailure('unauthorized', undefined, 'Signed out');
    return { base: s.serverUrl.replace(/\/+$/, ''), auth: { Authorization: `Bearer ${s.secret}` } };
  };

  async function send(path: string, init: RequestInit = {}) {
    const { base, auth } = current();
    let response: Response;
    try {
      response = await ports.fetch(appUrl(base, path), {
        ...init,
        headers: { ...auth, ...init.headers },
      });
    } catch {
      throw offline();
    }
    const body = await response.text();
    if (!response.ok) throw failureFor(response.status, body);
    return { status: response.status, body };
  }

  return { current, send };
}

export function createHttpRecordingsApi(session: SessionStore, ports: HttpPorts): RecordingsApi {
  const { current, send } = createRequester(session, ports);

  return {
    async createRecording(request: CreateRecordingRequest) {
      const { status, body } = await send('/api/recordings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(request),
      });
      const parsed: unknown = JSON.parse(body);
      const id =
        parsed && typeof parsed === 'object' && 'id' in parsed
          ? (parsed as { id: unknown }).id
          : null;
      if (typeof id !== 'string') throw new ApiFailure('server', status, 'The server sent no id');
      return { id, created: status === 201 };
    },
    async putAudio(id, uri, mimeType) {
      const { base, auth } = current();
      let result: FileUploadResult;
      try {
        result = await ports.uploadFile(
          appUrl(base, `/api/recordings/${encodeURIComponent(id)}/audio`),
          uri,
          {
            method: 'PUT',
            headers: { ...auth, 'Content-Type': mimeType },
          },
        );
      } catch {
        throw offline();
      }
      if (result.status < 200 || result.status >= 300) {
        throw failureFor(result.status, result.body);
      }
    },
    async me() {
      const { body } = await send('/api/me');
      return JSON.parse(body) as Me;
    },
    async getSummary(serverId) {
      const { body } = await send(`/api/recordings/${encodeURIComponent(serverId)}/summary`);
      return JSON.parse(body) as SummaryCard;
    },
    async listShared() {
      const { body } = await send('/api/recordings?owner=others');
      return JSON.parse(body) as SharedRecordingsPage;
    },
    async getRecording(id) {
      const { body } = await send(`/api/recordings/${encodeURIComponent(id)}`);
      return JSON.parse(body) as ServerRecordingPage;
    },
    // The stream, never the download (D7): the player sends the bearer itself.
    audioSource(id) {
      const { base, auth } = current();
      return {
        uri: appUrl(base, `/api/recordings/${encodeURIComponent(id)}/audio`),
        headers: auth,
      };
    },
  };
}
