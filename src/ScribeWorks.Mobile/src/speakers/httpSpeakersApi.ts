import type { AuthHeaderSource } from '../auth/AuthHeaderSource';
import type { SessionStore } from '../core/session/SessionStore';
import type {
  RecordingSpeakers,
  SpeakerNameSuggestion,
  SpeakerSegment,
  SpeakersApi,
  SpeakersView,
} from '../core/speakers/SpeakersApi';
import { readSpeakersView } from '../core/recordings/readRecordingPage';
import { ApiFailure } from '../core/upload/RecordingsApi';
import { appUrl } from '../upload/appUrl';
import { failureFor, type HttpPorts } from '../upload/httpRecordingsApi';

// The speakers part of the server's recording page (K2); the page has more, the phone reads only these.
interface RecordingPage {
  speakers: SpeakersView;
  segments: SpeakerSegment[];
  audioUrl: string | null;
}

// Failures are ApiFailure as in httpRecordingsApi. 'offline' means the server could not be reached; 'unauthorized',
// 'pending' and 'rejected' are about the account; 'client' with 404 or 400 means the server refused this request.
export function createHttpSpeakersApi(
  session: SessionStore,
  ports: HttpPorts,
  authHeaders: AuthHeaderSource,
): SpeakersApi {
  async function send(path: string, init: RequestInit = {}) {
    const s = session.get();
    if (!s) throw new ApiFailure('unauthorized', undefined, 'Signed out');
    const base = s.serverUrl.replace(/\/+$/, '');
    const auth = await authHeaders.headers();
    let response: Response;
    try {
      response = await ports.fetch(appUrl(base, path), {
        ...init,
        headers: { ...auth, ...init.headers },
      });
    } catch {
      throw new ApiFailure('offline', undefined, 'No connection to the server');
    }
    const body = await response.text();
    if (!response.ok) throw failureFor(response.status, body);
    return { base, body };
  }

  // The server gives the audio as a path on itself; the phone plays it from the full address.
  const readPage = ({ base, body }: { base: string; body: string }): RecordingSpeakers => {
    const page = JSON.parse(body) as RecordingPage;
    return {
      speakers: readSpeakersView(page.speakers),
      segments: page.segments,
      audioUrl: page.audioUrl ? appUrl(base, page.audioUrl) : null,
    };
  };

  return {
    async get(serverId) {
      return readPage(await send(`/api/recordings/${encodeURIComponent(serverId)}`));
    },
    async name(serverId, speakerId, name) {
      return readPage(
        await send(
          `/api/recordings/${encodeURIComponent(serverId)}/speakers/${encodeURIComponent(speakerId)}`,
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ name }),
          },
        ),
      );
    },
    async identify(serverId, options) {
      return readPage(
        await send(`/api/recordings/${encodeURIComponent(serverId)}/speakers/identify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            keepFixes: options.keepFixes,
            expectedSpeakers: options.expectedSpeakers,
          }),
        }),
      );
    },
    async names(prefix) {
      const { body } = await send(`/api/speaker-names?q=${encodeURIComponent(prefix)}`);
      return (JSON.parse(body) as { names: SpeakerNameSuggestion[] }).names;
    },
  };
}
