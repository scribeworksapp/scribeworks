import { afterEach, describe, expect, it } from 'vitest';
import { expectMatchesGolden } from '../test-support/goldenShape';
import { stubContract } from '../test-support/stubContract';
import { ApiError } from './client';
import { improveTranscriptionApi } from './improveTranscription';
import type {
  ImproveTranscriptionView,
  SetImproveTranscriptionRequest,
} from './improveTranscriptionTypes';

const joined: ImproveTranscriptionView = {
  shown: true,
  joined: true,
  sinceLabel: 'On since 13 Dec 2026',
  canJoin: true,
  needsAudioLabel: null,
};

describe('improve transcription against the C2 goldens', () => {
  let restore = () => {};
  afterEach(() => restore());

  it('the views and the request match', () => {
    expectMatchesGolden('improve-transcription/improve-transcription.json', joined);
    expectMatchesGolden('improve-transcription/improve-transcription-no-audio.json', {
      ...joined,
      joined: false,
      sinceLabel: null,
      canJoin: false,
      needsAudioLabel: 'None',
    } satisfies ImproveTranscriptionView);
    expectMatchesGolden('improve-transcription/improve-transcription-off.json', {
      shown: false,
      joined: false,
      sinceLabel: null,
      canJoin: false,
      needsAudioLabel: null,
    } satisfies ImproveTranscriptionView);
    expectMatchesGolden('improve-transcription/set-request.json', {
      joined: true,
    } satisfies SetImproveTranscriptionRequest);
  });

  it('get and set read the view', async () => {
    restore = stubContract({
      'GET /api/settings/improve-transcription': 'improve-transcription/improve-transcription.json',
      'PUT /api/settings/improve-transcription': 'improve-transcription/improve-transcription.json',
    });
    expect((await improveTranscriptionApi.get()).joined).toBe(true);
    expect((await improveTranscriptionApi.set(true)).sinceLabel).toBe('On since 13 Dec 2026');
  });

  it.each([
    ['no_audio_on_server', 'error-no-audio-on-server.json'],
    ['improve_transcription_off', 'error-improve-transcription-off.json'],
  ])('a 409 reads as ApiError(%s)', async (message, file) => {
    restore = stubContract({
      'PUT /api/settings/improve-transcription': {
        status: 409,
        file: `improve-transcription/${file}`,
      },
    });
    const error = await improveTranscriptionApi.set(true).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ message, status: 409 });
  });
});
