import { describe, expect, it } from 'vitest';
import { createFakeCardPermission } from '../../core/recorder/fakeCardPermission';
import { createFakeLockCard } from '../../core/recorder/fakeLockCard';
import type { MicPermissionPort } from '../../core/recorder/MicSource';
import { createLockStartSetup } from './lockStartSetup';

function micWith(granted: boolean, canAskAgain: boolean) {
  const calls = { request: 0 };
  const port: MicPermissionPort = {
    get: async () => ({ granted, canAskAgain }),
    request: async () => {
      calls.request++;
      return { granted, canAskAgain };
    },
  };
  return { port, calls };
}

function setup(
  over: {
    mic?: [boolean, boolean];
    cards?: boolean;
    platform?: 'android' | 'ios';
    manufacturer?: string | null;
    modelId?: string | null;
    openSettingsApp?: () => Promise<void>;
  } = {},
) {
  const lockCard = createFakeLockCard();
  const mic = micWith(...(over.mic ?? [true, true]));
  const cards = createFakeCardPermission(over.cards ?? true);
  const setup = createLockStartSetup(
    lockCard,
    mic.port,
    cards,
    over.platform ?? 'android',
    { manufacturer: over.manufacturer ?? null, modelId: over.modelId ?? null },
    over.openSettingsApp ?? (async () => {}),
  );
  return { lockCard, mic, cards, setup };
}

describe('lockStartSetup', () => {
  it('lockStartSetup_Readiness_CombinesNativeMicAndCards', async () => {
    const { setup: s, lockCard } = setup({ mic: [false, true], cards: false, platform: 'ios' });
    lockCard.setLockStart({ enabled: true, supported: true, tileAdded: null, recordEntry: null });

    expect(await s.readiness()).toEqual({
      enabled: true,
      supported: true,
      tileAdded: null,
      recordEntry: null,
      mic: 'ask',
      cards: false,
      platform: 'ios',
      maker: 'other',
      actionButton: false,
    });
  });

  it('readiness: a mic that can not be asked again reads denied; a granted one allowed', async () => {
    expect((await setup({ mic: [false, false] }).setup.readiness()).mic).toBe('denied');
    expect((await setup({ mic: [true, true] }).setup.readiness()).mic).toBe('allowed');
  });

  it('lockStartSetup_RequestCards_OpensSettingsWhenStillOff', async () => {
    const off = setup({ cards: false });
    await off.setup.requestCards();
    expect(off.cards.askOnceCalls).toBe(1);
    expect(off.cards.openSettingsCalls).toBe(1);

    const on = setup({ cards: true });
    await on.setup.requestCards();
    expect(on.cards.askOnceCalls).toBe(1);
    expect(on.cards.openSettingsCalls).toBe(0);
  });

  it('lockStartSetup_SetEnabled_CallsNative', async () => {
    const { setup: s, lockCard } = setup();
    await s.setEnabled(true);

    expect((await lockCard.lockStartStatus()).enabled).toBe(true);
  });

  it('requestMic asks when it can, opens settings when it can not ask again, and does nothing when granted', async () => {
    const askable = setup({ mic: [false, true] });
    await askable.setup.requestMic();
    expect(askable.mic.calls.request).toBe(1);
    expect(askable.cards.openSettingsCalls).toBe(0);

    const stuck = setup({ mic: [false, false] });
    await stuck.setup.requestMic();
    expect(stuck.mic.calls.request).toBe(0);
    expect(stuck.cards.openSettingsCalls).toBe(1);

    const granted = setup();
    await granted.setup.requestMic();
    expect(granted.mic.calls.request).toBe(0);
    expect(granted.cards.openSettingsCalls).toBe(0);
  });

  it('requestAddTile passes the native answer through', async () => {
    const { setup: s, lockCard } = setup();

    expect(await s.requestAddTile()).toBe('added');
    expect((await lockCard.lockStartStatus()).tileAdded).toBe(true);
  });
});
