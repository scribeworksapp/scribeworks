import type { SpeakerRerun } from '../core/speakers/SpeakerRerun';

// TODO: the re-run service replaces this; until then there is nothing to re-run.
export function createSpeakerRerun(): SpeakerRerun {
  return {
    where: () => 'none',
    async rerun() {},
  };
}
