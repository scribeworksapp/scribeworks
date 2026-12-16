import { describe, expect, it } from 'vitest';
import { golden, shapeDiff } from '../../upload/goldenShape';
import { ApiFailure } from '../upload/RecordingsApi';
import { createFakeImproveTranscription } from './fakeImproveTranscription';
import type { SetImproveTranscriptionRequest } from './ImproveTranscriptionApi';

const dir = 'improve-transcription';

describe('improve transcription against the C2 goldens', () => {
  it('the joined view has the golden shape and values', async () => {
    const fake = createFakeImproveTranscription({
      joined: true,
      sinceLabel: 'On since 13 Dec 2026',
    });
    const view = await fake.get();
    expect(shapeDiff(view, golden(`${dir}/improve-transcription.json`))).toEqual([]);
    expect(view).toEqual(golden(`${dir}/improve-transcription.json`));
  });

  it('with no audio on the server it cannot join and says why', async () => {
    const fake = createFakeImproveTranscription({
      canJoin: false,
      needsAudioLabel: (
        golden(`${dir}/improve-transcription-no-audio.json`) as { needsAudioLabel: string }
      ).needsAudioLabel,
    });
    expect(await fake.get()).toEqual(golden(`${dir}/improve-transcription-no-audio.json`));
    await expect(fake.set(true)).rejects.toMatchObject({
      kind: 'client',
      status: 409,
      message: `${(golden(`${dir}/error-no-audio-on-server.json`) as { error: string }).error} (409)`,
    });
  });

  it('with the server switch off nothing is shown and a set is refused', async () => {
    const fake = createFakeImproveTranscription({ shown: false, canJoin: false });
    expect(await fake.get()).toEqual(golden(`${dir}/improve-transcription-off.json`));
    const error = await fake.set(true).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiFailure);
    expect((error as ApiFailure).message).toBe(
      `${(golden(`${dir}/error-improve-transcription-off.json`) as { error: string }).error} (409)`,
    );
  });

  it('set sends { joined } and the view follows it', async () => {
    const request: SetImproveTranscriptionRequest = { joined: true };
    expect(shapeDiff(request, golden(`${dir}/set-request.json`))).toEqual([]);
    expect(request).toEqual(golden(`${dir}/set-request.json`));
    const fake = createFakeImproveTranscription();
    const view = await fake.set(true);
    expect(fake.sets).toEqual([true]);
    expect(view.joined).toBe(true);
    expect(shapeDiff(view, golden(`${dir}/improve-transcription.json`))).toEqual([]);
    expect((await fake.set(false)).joined).toBe(false);
  });
});
