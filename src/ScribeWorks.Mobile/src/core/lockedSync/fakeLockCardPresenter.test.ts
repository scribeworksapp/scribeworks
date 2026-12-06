import { describe, expect, it } from 'vitest';
import type { PresenterContext, PresenterResult } from './LockCardPresenter';
import { createFakeLockCardPresenter } from './fakeLockCardPresenter';

const ctx: PresenterContext = {
  platform: 'android',
  useMobileData: false,
  serverHost: 'example.test',
  signedIn: true,
  hot: false,
  battery: 1,
  charging: true,
  budgetUsed: false,
  mobileDataOnce: new Set(),
};

describe('fakeLockCardPresenter', () => {
  it('fakeLockCardPresenter_ReturnsConfigured', () => {
    const waiting: PresenterResult = {
      phase: 'waiting',
      card: {
        title: 'ScribeWorks',
        text: 'Waiting for Wi-Fi',
        progress: null,
        ongoing: false,
        action: { id: 'use_mobile_data', label: 'Use mobile data' },
      },
      schedule: { reason: 'wifi', delayMs: 0 },
      widget: { toSync: 1, lastSyncAt: null },
    };
    const presenter = createFakeLockCardPresenter();
    expect(presenter.present([], ctx).phase).toBe('done');

    presenter.configure(waiting);

    expect(presenter.present([], ctx)).toBe(waiting);
    expect(presenter.calls).toHaveLength(2);
    expect(presenter.calls[1].ctx).toBe(ctx);
  });
});
