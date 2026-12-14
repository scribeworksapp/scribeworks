import { ApiFailure } from '../upload/RecordingsApi';
import type { ImproveTranscriptionApi, ImproveTranscriptionView } from './ImproveTranscriptionApi';

export interface FakeImproveTranscription extends ImproveTranscriptionApi {
  // What get answers with, and what set changes.
  view: ImproveTranscriptionView;
  // Every set call that reached the fake, in order.
  sets: boolean[];
  // Makes every later call reject with this; null stops failing.
  failWith: ApiFailure | null;
}

const notJoined: ImproveTranscriptionView = {
  shown: true,
  joined: false,
  sinceLabel: null,
  canJoin: true,
  needsAudioLabel: null,
};

// Answers like the server: turning it on needs audio on the server (D22), and nothing changes while the server's switch is
// off (D28).
export function createFakeImproveTranscription(
  seed: Partial<ImproveTranscriptionView> = {},
): FakeImproveTranscription {
  const fake: FakeImproveTranscription = {
    view: { ...notJoined, ...seed },
    sets: [],
    failWith: null,
    get: async () => {
      if (fake.failWith) throw fake.failWith;
      return { ...fake.view };
    },
    set: async (joined) => {
      if (fake.failWith) throw fake.failWith;
      fake.sets.push(joined);
      if (!fake.view.shown) {
        throw new ApiFailure('client', 409, 'improve_transcription_off (409)');
      }
      if (joined && !fake.view.canJoin) {
        throw new ApiFailure('client', 409, 'no_audio_on_server (409)');
      }
      fake.view = {
        ...fake.view,
        joined,
        sinceLabel: joined ? 'On since 13 Dec 2026' : null,
      };
      return { ...fake.view };
    },
  };
  return fake;
}
