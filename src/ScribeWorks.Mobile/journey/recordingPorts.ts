import { readFile } from 'node:fs/promises';
import type { HttpPorts } from '../src/upload/httpRecordingsApi';

export interface RecordedCall {
  method: string;
  path: string;
  status: number;
}

// The phone sends /api/app/...; the OpenAPI document and the report say /api/...
function documentPath(url: string): string {
  const path = new URL(url).pathname;
  return path.startsWith('/api/app/') ? `/api/${path.slice('/api/app/'.length)}` : path;
}

export interface RecordingPorts {
  ports: HttpPorts;
  // Starts a new step: the calls from now on go to the returned list.
  startStep(): RecordedCall[];
  lastReply(): unknown;
}

// The network edges the phone's clients use, over a plain fetch: each call is recorded into the current step, and the last
// JSON body is kept as the server sent it.
export function createRecordingPorts(baseFetch: typeof fetch): RecordingPorts {
  let calls: RecordedCall[] = [];
  let reply: unknown = undefined;

  async function record(url: string, init: RequestInit | undefined, response: Response) {
    calls.push({
      method: (init?.method ?? 'GET').toUpperCase(),
      path: documentPath(url),
      status: response.status,
    });
    try {
      reply = JSON.parse(await response.clone().text());
    } catch {
      reply = undefined;
    }
  }

  const recordingFetch: typeof fetch = async (input, init) => {
    const response = await baseFetch(input, init);
    await record(String(input), init, response);
    return response;
  };

  return {
    ports: {
      fetch: recordingFetch,
      async uploadFile(url, uri, options) {
        const response = await recordingFetch(url, {
          method: options.method,
          headers: options.headers,
          body: await readFile(uri),
        });
        return { status: response.status, body: await response.text() };
      },
    },
    startStep() {
      calls = [];
      return calls;
    },
    lastReply: () => reply,
  };
}
