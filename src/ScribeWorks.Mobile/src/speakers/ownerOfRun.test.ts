import { describe, expect, it } from 'vitest';
import { joinWindows } from '../core/speakers/speakerJoin';
import {
  FOLD_MIN_SECONDS,
  FOLD_MIN_SHARE,
  APART_SECONDS,
  APART_THRESHOLD,
  JOIN_THRESHOLD,
} from '../core/speakers/speakerTuning';
import { windowsFourSpeakers } from '../core/speakers/windows.fixture';
import { EMBEDDING_MODEL_SHA } from '../core/voice/embeddingModel';
import { createFakeVoicePrintStore } from '../core/voice/fakeVoicePrintStore';
import type { VoicePrintStore } from '../core/voice/VoicePrintStore';
import { ownerOfRun } from './ownerOfRun';
import { ownerPrint } from './ownerPrint.fixture';

const joined = joinWindows(windowsFourSpeakers, {
  threshold: JOIN_THRESHOLD,
  apartSeconds: APART_SECONDS,
  apartThreshold: APART_THRESHOLD,
  numClusters: null,
  minShare: FOLD_MIN_SHARE,
  minSeconds: FOLD_MIN_SECONDS,
});

describe('ownerOfRun', () => {
  it('is null with no stored print', async () => {
    const owner = await ownerOfRun(
      windowsFourSpeakers,
      joined.speakerOf,
      createFakeVoicePrintStore(),
    );

    expect(owner).toBeNull();
  });

  it('is null for another modelSha', async () => {
    const store = createFakeVoicePrintStore(ownerPrint({ modelSha: 'f'.repeat(64) }));

    const owner = await ownerOfRun(windowsFourSpeakers, joined.speakerOf, store);

    expect(owner).toBeNull();
  });

  it('is null when load throws', async () => {
    const locked: VoicePrintStore = {
      load: async () => {
        throw new Error('locked');
      },
      save: async () => {},
      clear: async () => {},
    };

    const owner = await ownerOfRun(windowsFourSpeakers, joined.speakerOf, locked);

    expect(owner).toBeNull();
  });

  it("returns number, score and modelSha from the print's own rules", async () => {
    const store = createFakeVoicePrintStore(ownerPrint());

    const owner = await ownerOfRun(windowsFourSpeakers, joined.speakerOf, store);

    expect(owner).toMatchObject({ number: 1, modelSha: EMBEDDING_MODEL_SHA });
    expect(owner?.score).toBeGreaterThan(0.9);

    const strict = createFakeVoicePrintStore(ownerPrint({ matchAt: 1.5 }));
    expect(await ownerOfRun(windowsFourSpeakers, joined.speakerOf, strict)).toBeNull();
  });
});
