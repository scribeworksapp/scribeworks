import { scenario } from '../lazy';
import type { Scenario } from '../../scenario';
import type { Services } from '../../../src/services/Services';
import type { ServerTranscriptionSettingsValue } from '../../../src/core/transcription/ServerTranscriptionSettings';
import type { TranscriptionOptions } from '../../../src/core/transcription/TranscriptionApi';

export const names = [
  'sx-settings-off',
  'sx-settings-on',
  'sx-settings-switch-off',
  'sx-settings-admin-off',
  'sx-settings-removed',
  'sx-settings-cloud-off',
] as const;

type Seeds = typeof import('../../seeds');

// A signed-in person whose server answers with `options`, and whose own setting is `setting`. The app's modules load here,
// not at the top of the file: the spec reads this file in plain Node.
const offering =
  (
    pick: (
      fake: typeof import('../../../src/core/transcription/fakeTranscriptionApi'),
    ) => TranscriptionOptions,
    setting: Partial<ServerTranscriptionSettingsValue>,
  ) =>
  (s: Seeds) =>
  async (): Promise<Partial<Services>> => {
    const [fake, store, settings] = await Promise.all([
      import('../../../src/core/transcription/fakeTranscriptionApi'),
      import('../../../src/core/transcription/TranscriptionOptionsStore'),
      import('../../../src/core/transcription/fakeServerTranscriptionSettings'),
    ]);
    const base = await s.seedSignedIn();
    const transcriptionApi = fake.createFakeTranscriptionApi(pick(fake));
    const transcriptionOptions = store.createTranscriptionOptionsStore(
      transcriptionApi,
      base.session!,
    );
    await transcriptionOptions.refresh();
    return {
      ...base,
      transcriptionApi,
      transcriptionOptions,
      serverTranscriptionSettings: settings.createFakeServerTranscriptionSettings(setting),
    };
  };

const group = {
  screen: (s: Seeds) => s.GroupScreen,
  params: { group: 'languages' },
  nav: { title: 'Languages & transcription', back: true },
} as const;

// The Settings › Languages & transcription screen: the server switch off and on, and the states around it.
export const scenarios: Record<(typeof names)[number], Scenario> = {
  // The server doesn't offer it and it was never on: no row, the screen as it was before.
  'sx-settings-off': scenario({ ...group, seed: (s) => s.seedServerTranscriptionOff }),
  // Turned on, the admin's default picked.
  'sx-settings-on': scenario({ ...group, seed: (s) => s.seedServerTranscriptionOn }),
  // Offered, and the person hasn't turned it on.
  'sx-settings-switch-off': scenario({
    ...group,
    seed: offering((f) => f.fakeOptions, {}),
  }),
  // The admin turned it off after the person had: greyed, the choice kept.
  'sx-settings-admin-off': scenario({
    ...group,
    seed: offering((f) => f.fakeOptionsOff, { on: true }),
  }),
  // The picked model is no longer offered.
  'sx-settings-removed': scenario({
    ...group,
    seed: offering((f) => f.fakeOptions, { on: true, model: 'local/removed-model' }),
  }),
  // A cloud model was picked and cloud models have since been turned off.
  'sx-settings-cloud-off': scenario({
    ...group,
    seed: offering(
      (f) => ({
        ...f.fakeOptions,
        models: f.fakeOptions.models.filter((m) => m.where === 'server'),
      }),
      { on: true, model: 'cloud/6f1d3c52a8e44b0f9a7d2b6c1e5f4a30/openai/whisper-1' },
    ),
  }),
};
