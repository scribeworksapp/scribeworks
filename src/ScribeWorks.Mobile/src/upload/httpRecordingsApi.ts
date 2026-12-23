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
import type { CleanupSettingsView, CleanupView } from '../core/cleanup/types';
import type {
  AddTermResult,
  AffectedView,
  PhoneVocabularyView,
  TermRowView,
} from '../core/vocabulary/types';
import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import { readMe } from '../core/account/readMe';
import { readCleanup } from '../core/cleanup/readCleanup';
import { readCleanupSettings } from '../core/cleanup/readCleanupSettings';
import { readRecordingPage } from '../core/recordings/readRecordingPage';
import { readSharedRecordings } from '../core/recordings/readSharedRecordings';
import { readSummary } from '../core/summary/readSummary';
import {
  readAddTermResult,
  readAffected,
  readPhoneVocabulary,
  readTermRow,
} from '../core/vocabulary/readVocabulary';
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
    options: { method: 'PUT' | 'POST'; headers: Record<string, string> },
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
export function createRequester(
  session: SessionStore,
  ports: Pick<HttpPorts, 'fetch'>,
  authHeaders: AuthHeaderSource,
) {
  const current = () => {
    const s = session.get();
    if (!s) throw new ApiFailure('unauthorized', undefined, 'Signed out');
    return { base: s.serverUrl.replace(/\/+$/, '') };
  };

  async function send(path: string, init: RequestInit = {}) {
    const { base } = current();
    const auth = await authHeaders.headers();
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

const jsonHeaders = { 'Content-Type': 'application/json' };

export function createHttpRecordingsApi(
  session: SessionStore,
  ports: HttpPorts,
  authHeaders: AuthHeaderSource,
): RecordingsApi {
  const { current, send } = createRequester(session, ports, authHeaders);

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
    async putPhoneSpeakers(serverId, body) {
      await send(`/api/recordings/${encodeURIComponent(serverId)}/speakers/phone`, {
        method: 'PUT',
        headers: jsonHeaders,
        body: JSON.stringify(body),
      });
    },
    async replaceTranscript(serverId, body) {
      try {
        await send(`/api/recordings/${encodeURIComponent(serverId)}/transcript`, {
          method: 'PUT',
          headers: jsonHeaders,
          body: JSON.stringify(body),
        });
      } catch (error) {
        // The server is still working on this recording's speakers, clean-up or summary: try again later.
        if (error instanceof ApiFailure && error.status === 409)
          throw new ApiFailure('server', 409, error.message);
        throw error;
      }
    },
    async putAudio(id, uri, mimeType) {
      const { base } = current();
      const auth = await authHeaders.headers();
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
      return readMe(JSON.parse(body) as Me);
    },
    async getSummary(serverId) {
      const { body } = await send(`/api/recordings/${encodeURIComponent(serverId)}/summary`);
      return readSummary(JSON.parse(body) as SummaryCard);
    },
    async listMine() {
      const { body } = await send('/api/recordings?owner=mine');
      return (JSON.parse(body) as SharedRecordingsPage).rows.map(({ id, title }) => ({
        id,
        title,
      }));
    },
    async listShared() {
      const { body } = await send('/api/recordings?owner=others');
      return readSharedRecordings(JSON.parse(body) as SharedRecordingsPage);
    },
    async getRecording(id) {
      const { body } = await send(`/api/recordings/${encodeURIComponent(id)}`);
      return readRecordingPage(JSON.parse(body) as ServerRecordingPage);
    },
    async getCleanup(serverId) {
      const { body } = await send(`/api/recordings/${encodeURIComponent(serverId)}/cleanup`);
      return readCleanup(JSON.parse(body) as CleanupView);
    },
    async startCleanup(serverId, request = {}) {
      const { body } = await send(`/api/recordings/${encodeURIComponent(serverId)}/cleanup`, {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify(request),
      });
      return readCleanup(JSON.parse(body) as CleanupView);
    },
    async getPhoneVocabulary() {
      const { body } = await send('/api/vocabulary/phone');
      return readPhoneVocabulary(JSON.parse(body) as PhoneVocabularyView);
    },
    async addTerm(request) {
      const { body } = await send('/api/vocabulary', {
        method: 'POST',
        headers: jsonHeaders,
        body: JSON.stringify(request),
      });
      return readAddTermResult(JSON.parse(body) as AddTermResult);
    },
    async updateTerm(id, request) {
      const { body } = await send(`/api/vocabulary/${encodeURIComponent(id)}`, {
        method: 'PUT',
        headers: jsonHeaders,
        body: JSON.stringify(request),
      });
      return readTermRow(JSON.parse(body) as TermRowView);
    },
    async getAffected(heard, excludeRecordingId) {
      const query = new URLSearchParams();
      for (const form of heard) query.append('heard', form);
      if (excludeRecordingId) query.append('exclude', excludeRecordingId);
      const { body } = await send(`/api/vocabulary/affected?${query.toString()}`);
      return readAffected(JSON.parse(body) as AffectedView);
    },
    async getCleanupSettings() {
      const { body } = await send('/api/settings/cleanup');
      return readCleanupSettings(JSON.parse(body) as CleanupSettingsView);
    },
    async putCleanupSettings(patch) {
      const { body } = await send('/api/settings/cleanup', {
        method: 'PUT',
        headers: jsonHeaders,
        body: JSON.stringify(patch),
      });
      return readCleanupSettings(JSON.parse(body) as CleanupSettingsView);
    },
    // The stream, never the download (D7): the player sends the bearer itself.
    audioSource(id) {
      const { base } = current();
      return {
        uri: appUrl(base, `/api/recordings/${encodeURIComponent(id)}/audio`),
        headers: authHeaders.cachedHeaders(),
      };
    },
  };
}
