import type { LiveConnection } from '@scribeworks/core';
import type { SessionStore } from '../src/core/session/SessionStore';
import type { PhoneClients } from '../src/compat/phoneClients';
import type { HttpPorts } from '../src/upload/httpRecordingsApi';

// K5. A step that throws has failed; the steps after it still run.
export interface Step {
  name: string;
  run(context: JourneyContext): Promise<void>;
  // Only for a step whose endpoint older supported servers don't have: checks what the app does there instead.
  olderServer?(context: JourneyContext): Promise<void>;
}

export interface JourneyContext {
  signIn: { server: string; code: string; verifier: string; headers: Record<string, string> }; // headers go to exchangeCode
  session: SessionStore;
  ports: HttpPorts; // records each call into the step's report; fetch the audio through it too
  clients: PhoneClients; // K6, built on session and ports
  connectLive(): LiveConnection; // through liveConnector; not started
  lastReply(): unknown; // the last JSON body as the server sent it, before a client reshapes it
  olderServer: boolean; // the run is against a released server older than this checkout
  ids: Map<string, string>; // what one step leaves for the next
  atEnd(close: () => Promise<void>): void; // runs when the journey ends, passed or failed
}
