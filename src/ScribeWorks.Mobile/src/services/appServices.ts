import { catchUpSpeakerModels } from '../models/speakerModelsCatchUp';
import { createServices } from './createServices';
import type { Services } from './Services';

let instance: Services | null = null;

// One services instance per JS runtime: the app's React tree and the headless sync task share it, so they share one
// pipeline, one repo and one set of settings.
export function getAppServices(): Services {
  if (!instance) {
    instance = createServices();
    void catchUpSpeakerModels(instance);
  }
  return instance;
}
