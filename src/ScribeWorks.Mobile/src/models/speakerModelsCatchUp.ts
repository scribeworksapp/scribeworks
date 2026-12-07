import type { Services } from '../services/Services';
import { networkAllowed } from '../upload/deviceEdges';

type CatchUpServices = Pick<
  Services,
  'models' | 'speakerModels' | 'speakerSettings' | 'uploadSettings'
>;

// D17: a phone that already has its transcription model gets the speaker models once, with no prompt, on Wi-Fi
// unless "Use mobile data" is on. Called once at app start.
export async function catchUpSpeakerModels(
  services: CatchUpServices,
  network: (useMobileData: boolean) => Promise<boolean> = networkAllowed,
): Promise<void> {
  const { models, speakerModels, speakerSettings, uploadSettings } = services;
  if (!speakerSettings.get().onPhone) return;
  if (models.state(models.selectedId()).status !== 'ready') return;
  const speakers = speakerModels.catalog()[0];
  if (speakerModels.state(speakers.id).status !== 'missing') return;
  if (!(await network(uploadSettings.get().useMobileData))) return;
  try {
    await speakerModels.ensure(speakers.id, () => undefined, new AbortController().signal);
  } catch {
    // The settings row shows the failed state; the server finds speakers meanwhile.
  }
}
