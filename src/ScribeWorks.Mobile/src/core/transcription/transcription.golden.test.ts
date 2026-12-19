import { describe, expect, it } from 'vitest';
import { golden, shapeDiff } from '../../upload/goldenShape';
import { ApiFailure } from '../upload/RecordingsApi';
import {
  createFakeTranscriptionApi,
  fakeOptions,
  fakeOptionsOff,
  fakeQueuedStatus,
} from './fakeTranscriptionApi';
import type { CloudSpeechConsentRequest, TranscribeOnServerRequest } from './TranscriptionApi';

const dir = 'transcription';

describe('the fake transcription API against the K4–K6 goldens', () => {
  it('answers the options golden', async () => {
    const options = await createFakeTranscriptionApi().getOptions();
    expect(shapeDiff(options, golden(`${dir}/options.json`))).toEqual([]);
    expect(options).toEqual(golden(`${dir}/options.json`));
  });

  it('answers the off golden when the server offers nothing', async () => {
    const options = await createFakeTranscriptionApi(fakeOptionsOff).getOptions();
    expect(options).toEqual(golden(`${dir}/options-off.json`));
  });

  it('consent sends the golden request and clears needsConsent for that provider', async () => {
    const request: CloudSpeechConsentRequest = { providerId: '' };
    const { providerId } = golden(`${dir}/consent-request.json`) as CloudSpeechConsentRequest;
    expect(shapeDiff(request, { providerId })).toEqual([]);
    const fake = createFakeTranscriptionApi();
    const view = await fake.giveConsent(providerId);
    expect(fake.consents).toEqual([providerId]);
    expect(view.models.map((m) => m.needsConsent)).toEqual([false, false]);
    expect(shapeDiff(view, golden(`${dir}/options.json`))).toEqual([]);
  });

  it('transcribeOnServer sends the golden body shape and answers the queued status', async () => {
    const body = golden(
      'recordings/transcribe-on-server-request.json',
    ) as TranscribeOnServerRequest;
    const fake = createFakeTranscriptionApi();
    const status = await fake.transcribeOnServer('rec-1', body.model ?? undefined);
    expect(fake.transcribed).toEqual([{ serverId: 'rec-1', model: body.model }]);
    expect(status).toEqual(fakeQueuedStatus);
    const page = golden('recordings/recording-page-server-queued.json') as {
      transcription: unknown;
    };
    expect(status).toEqual(page.transcription);
  });

  it('with the server switch off a transcribe request is the 409 of the golden', async () => {
    const fake = createFakeTranscriptionApi({ ...fakeOptions, shown: false });
    const code = (golden(`${dir}/error-server-transcription-off.json`) as { error: string }).error;
    const error = await fake.transcribeOnServer('rec-1').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiFailure);
    expect((error as ApiFailure).message).toBe(`${code} (409)`);
  });
});
