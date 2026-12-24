// @vitest-environment node
import type { LiveEvent } from '@scribeworks/core';
import { readdirSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// One sample per LiveEvent member. `satisfies` makes tsc refuse a missing member, a missing key or an extra key, so
// the samples' keys are exactly the type's.
const samples = {
  recordingChanged: { type: 'recordingChanged', recordingId: 'id' },
  recordingDeleted: { type: 'recordingDeleted', recordingId: 'id' },
  devicesChanged: { type: 'devicesChanged' },
  accountChanged: { type: 'accountChanged' },
  peopleChanged: { type: 'peopleChanged' },
  transcriptionChanged: { type: 'transcriptionChanged' },
} satisfies { [T in LiveEvent['type']]: Extract<LiveEvent, { type: T }> };

// Read at run time: a static JSON import makes the client build (tsc) need src/contracts, which the Docker frontend
// stage doesn't copy.
const dir = new URL('../../../contracts/live/', import.meta.url);
const goldens = readdirSync(dir)
  .filter((name) => name.endsWith('.json'))
  .map((name) => ({
    name,
    event: JSON.parse(readFileSync(new URL(name, dir), 'utf8')) as Record<string, unknown>,
  }));

describe('liveContract', () => {
  it('liveContract_WhenGoldenFilesRead_ShouldMatchLiveEventTypes', () => {
    expect(goldens.map((g) => g.name).sort()).toEqual(
      Object.keys(samples)
        .map((type) => `${type}.json`)
        .sort(),
    );
    for (const { name, event } of goldens) {
      const sample: Record<string, unknown> = samples[event.type as LiveEvent['type']];
      expect(sample, name).toBeDefined();
      expect(`${String(event.type)}.json`, name).toBe(name);
      expect(Object.keys(event).sort(), name).toEqual(Object.keys(sample).sort());
      for (const key of Object.keys(sample))
        expect(typeof event[key], `${name} ${key}`).toBe('string');
    }
  });
});
