import { describe, expect, it } from 'vitest';
import type { LiveEvent, LiveState } from './index';
import { createFakeLiveConnection } from './testing';

describe('fake live connection', () => {
  it('fake_WhenDelivered_ShouldReachListeners', () => {
    const fake = createFakeLiveConnection();
    const events: LiveEvent[] = [];
    const states: LiveState[] = [];
    const refused: number[] = [];
    const off = fake.onEvent((e) => events.push(e));
    fake.onState((s) => states.push(s));
    fake.onRefused((status) => refused.push(status));

    fake.start();
    fake.goLive();
    fake.deliver({ type: 'recordingDeleted', recordingId: 'r1' });
    fake.deliver({ type: 'unknown' } as unknown as LiveEvent);
    fake.drop();
    off();
    fake.deliver({ type: 'peopleChanged' });
    fake.refuse(403);

    expect(events).toEqual([{ type: 'recordingDeleted', recordingId: 'r1' }]);
    expect(states).toEqual(['live', 'reconnecting', 'offline']);
    expect(refused).toEqual([403]);
    expect(fake.starts).toBe(1);
    expect(fake.stops).toBe(0);
  });

  it('stop_WhenCalled_ShouldCountAndGoOffline', async () => {
    const fake = createFakeLiveConnection();
    fake.goLive();

    await fake.stop();

    expect(fake.stops).toBe(1);
    expect(fake.state()).toBe('offline');
  });

  it('fake_WhenStoppedOrRefused_ShouldNeverChangeStateOrDeliverAgain', async () => {
    const stopped = createFakeLiveConnection();
    const stoppedStates: LiveState[] = [];
    const stoppedRefusals: number[] = [];
    stopped.onState((s) => stoppedStates.push(s));
    stopped.onRefused((status) => stoppedRefusals.push(status));
    stopped.goLive();
    await stopped.stop();
    stopped.goLive();
    stopped.drop();
    stopped.refuse(401);

    const refused = createFakeLiveConnection();
    const refusedStates: LiveState[] = [];
    const refusals: number[] = [];
    refused.onState((s) => refusedStates.push(s));
    refused.onRefused((status) => refusals.push(status));
    const events: LiveEvent[] = [];
    refused.onEvent((e) => events.push(e));
    stopped.onEvent((e) => events.push(e));
    refused.refuse(403);
    refused.deliver({ type: 'accountChanged' });
    stopped.deliver({ type: 'accountChanged' });
    refused.goLive();
    refused.drop();
    refused.refuse(401);

    expect(stoppedStates).toEqual(['live', 'offline']);
    expect(stoppedRefusals).toEqual([]);
    expect(stopped.state()).toBe('offline');
    expect(events).toEqual([]);
    expect(refusedStates).toEqual(['offline']);
    expect(refusals).toEqual([403]);
    expect(refused.state()).toBe('offline');
  });
});
