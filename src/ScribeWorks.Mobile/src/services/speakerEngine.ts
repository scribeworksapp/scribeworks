import type { SpeakerEngine } from '../core/speakers/SpeakerEngine';

const unavailable = () => new Error('Finding speakers is not available on this phone yet.');

// TODO: the native adapters replace this.
export function createSpeakerEngine(): SpeakerEngine {
  return {
    diarizer: {
      available: async () => false,
      diarizeWindow: async () => {
        throw unavailable();
      },
    },
    embedder: () => ({
      available: async () => false,
      embed: async () => {
        throw unavailable();
      },
    }),
  };
}
