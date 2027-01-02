// K3: speaker commands. Each one resolves to the new recording view (K2); a failure rejects
// with the ApiError the client throws, whose message is the API's error code
// (speakers_busy, needs_audio, invalid_request).
import { counted } from '../findings/track';
import { api } from './client';
import type { IsMeRequest } from './voiceProfileTypes';
import type {
  IdentifyRequest,
  MergeSpeakerRequest,
  MoveSegmentsRequest,
  NameSpeakerRequest,
  RecordingPage,
  SpeakerNames,
  SplitSegmentRequest,
} from './recordingsTypes';

const recording = (id: string) => `/api/recordings/${encodeURIComponent(id)}`;
const speaker = (id: string, speakerId: string) =>
  `${recording(id)}/speakers/${encodeURIComponent(speakerId)}`;

// A null name puts "Speaker N" back, which isn't counted as naming.
export const rename = (id: string, speakerId: string, name: string | null) => {
  const saved = api.patch<RecordingPage>(speaker(id, speakerId), {
    name,
  } satisfies NameSpeakerRequest);
  return name === null ? saved : counted('speaker.named', saved);
};

export const merge = (id: string, speakerId: string, intoSpeakerId: string) =>
  api.post<RecordingPage>(`${speaker(id, speakerId)}/merge`, {
    intoSpeakerId,
  } satisfies MergeSpeakerRequest);

export const unmerge = (id: string, speakerId: string) =>
  api.post<RecordingPage>(`${speaker(id, speakerId)}/unmerge`);

export const moveSegments = (id: string, indexes: number[], toSpeakerId: string | null) =>
  api.post<RecordingPage>(`${recording(id)}/segments/move`, {
    indexes,
    toSpeakerId,
  } satisfies MoveSegmentsRequest);

export const splitSegment = (
  id: string,
  index: number,
  atChar: number,
  toSpeakerId: string | null,
) =>
  api.post<RecordingPage>(`${recording(id)}/segments/${index}/split`, {
    atChar,
    toSpeakerId,
  } satisfies SplitSegmentRequest);

// Resolves on 202 with the view, state queued.
export const identify = (id: string, keepFixes: boolean, expectedSpeakers: number | null) =>
  api.post<RecordingPage>(`${recording(id)}/speakers/identify`, {
    keepFixes,
    expectedSpeakers,
  } satisfies IdentifyRequest);

export const names = (prefix: string) =>
  api.get<SpeakerNames>(`/api/speaker-names?q=${encodeURIComponent(prefix)}`);

// "Yes, it's me" (true) or "Not me" (false). Resolves to the view; 409 speakers_busy rejects.
export const setIsMe = (id: string, speakerId: string, isMe: boolean) =>
  api.post<RecordingPage>(`${speaker(id, speakerId)}/me`, { isMe } satisfies IsMeRequest);

// "Not me" or "Not <name>" on a name a colleague's voice profile gave. Resolves to the view; 404 and 409 speakers_busy reject.
export const unmatchSpeaker = (id: string, speakerId: string) =>
  api.post<RecordingPage>(`${speaker(id, speakerId)}/unmatch`);
