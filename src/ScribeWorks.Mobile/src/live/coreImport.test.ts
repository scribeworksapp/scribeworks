import { createFakeLiveConnection } from '@scribeworks/core/testing';
import type { LiveEvent } from '@scribeworks/core';
import { describe, expect, it } from 'vitest';

// The phone resolves the shared client package (@scribeworks/core, TypeScript source) at run time, not only its types.
describe('@scribeworks/core in the phone', () => {
  it('coreImport_WhenTestingEntryImported_ShouldDeliverEvents', () => {
    const fake = createFakeLiveConnection();
    const events: LiveEvent[] = [];
    fake.onEvent((e) => events.push(e));

    fake.deliver({ type: 'devicesChanged' });

    expect(events).toEqual([{ type: 'devicesChanged' }]);
  });
});
