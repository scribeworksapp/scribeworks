import { renderHook, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakePermissions } from '../../core/permissions/fakePermissions';
import type { PermissionState } from '../../core/permissions/types';
import { createFakeLockStartSetup } from '../../core/recorder/fakeLockStartSetup';
import { ServicesProvider } from '../../services/ServicesProvider';
import { useRecordingSummary } from './recording';

async function summary(mic: PermissionState, lockStartEnabled: boolean) {
  const overrides = {
    permissions: createFakePermissions({ microphone: mic }),
    lockStart: createFakeLockStartSetup({ enabled: lockStartEnabled }),
  };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ServicesProvider overrides={overrides}>{children}</ServicesProvider>
  );
  const hook = await renderHook(() => useRecordingSummary(), { wrapper });
  await waitFor(() => expect(hook.result.current.text).not.toBe(''));
  return hook;
}

describe('useRecordingSummary', () => {
  it('RecordingSummarySaysMicAndLockStart', async () => {
    const off = await summary('allowed', false);
    expect(off.result.current).toEqual({
      text: 'Mic allowed · lock-screen start off',
      needsAction: false,
    });
    const on = await summary('allowed', true);
    expect(on.result.current.text).toBe('Mic allowed · lock-screen start on');
  });

  it('RecordingSummaryNeedsActionWhenMicDenied', async () => {
    const hook = await summary('denied', true);
    expect(hook.result.current).toEqual({ text: 'Microphone not allowed', needsAction: true });
  });

  it('keeps the same object across renders', async () => {
    const hook = await summary('allowed', false);
    const first = hook.result.current;
    await hook.rerender({});
    expect(hook.result.current).toBe(first);
  });
});
