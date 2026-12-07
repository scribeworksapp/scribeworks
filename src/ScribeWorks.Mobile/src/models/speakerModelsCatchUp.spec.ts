import { createFakeModelStore } from '../core/transcribe/fakeTranscribe';
import type { ModelState, ModelStore } from '../core/transcribe/ModelStore';
import { createFakeSpeakerSettings } from '../core/speakers/fakeSpeakerSettings';
import { createFakeUploadSettings } from '../core/upload/fakeUpload';
import { catchUpSpeakerModels } from './speakerModelsCatchUp';

function setup(opts: {
  onPhone?: boolean;
  transcription?: ModelState['status'];
  speakers?: ModelState['status'];
  useMobileData?: boolean;
}) {
  const ensure = jest.fn().mockResolvedValue({ id: 'x', files: {} });
  const base = createFakeModelStore();
  const models: ModelStore = {
    ...base,
    state: () => ({ status: opts.transcription ?? 'ready', progress: 0 }),
  };
  const speakerModels: ModelStore = {
    ...base,
    state: () => ({ status: opts.speakers ?? 'missing', progress: 0 }),
    ensure,
  };
  const uploadSettings = createFakeUploadSettings();
  void uploadSettings.set({ useMobileData: opts.useMobileData ?? false });
  const speakerSettings = createFakeSpeakerSettings({ onPhone: opts.onPhone ?? true });
  const services = { models, speakerModels, speakerSettings, uploadSettings };
  return { services, ensure };
}

const wifi = async (useMobileData: boolean) => useMobileData || false;
const wifiOn = async () => true;

describe('catchUpSpeakerModels', () => {
  it('ensures once when the transcription model is ready and the speaker models are missing', async () => {
    const { services, ensure } = setup({});
    await catchUpSpeakerModels(services, wifiOn);
    expect(ensure).toHaveBeenCalledTimes(1);
  });

  it('does nothing when the switch is off', async () => {
    const { services, ensure } = setup({ onPhone: false });
    await catchUpSpeakerModels(services, wifiOn);
    expect(ensure).not.toHaveBeenCalled();
  });

  it('does nothing when the speaker models are ready', async () => {
    const { services, ensure } = setup({ speakers: 'ready' });
    await catchUpSpeakerModels(services, wifiOn);
    expect(ensure).not.toHaveBeenCalled();
  });

  it('does nothing before the transcription model is ready', async () => {
    const { services, ensure } = setup({ transcription: 'missing' });
    await catchUpSpeakerModels(services, wifiOn);
    expect(ensure).not.toHaveBeenCalled();
  });

  it('does nothing on mobile data with Use mobile data off', async () => {
    const { services, ensure } = setup({ useMobileData: false });
    await catchUpSpeakerModels(services, wifi);
    expect(ensure).not.toHaveBeenCalled();
  });

  it('goes ahead on mobile data when Use mobile data is on', async () => {
    const { services, ensure } = setup({ useMobileData: true });
    await catchUpSpeakerModels(services, wifi);
    expect(ensure).toHaveBeenCalledTimes(1);
  });

  it('swallows a failed download', async () => {
    const { services, ensure } = setup({});
    ensure.mockRejectedValue(new Error('offline'));
    await expect(catchUpSpeakerModels(services, wifiOn)).resolves.toBeUndefined();
  });
});
