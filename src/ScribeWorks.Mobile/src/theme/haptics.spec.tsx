import { act, renderHook } from '@testing-library/react-native';
import * as Haptics from 'expo-haptics';
import type { ReactNode } from 'react';
import { createFakeHapticsSettings } from '../core/haptics/fakeHapticsSettings';
import { ServicesProvider } from '../services/ServicesProvider';
import { useHaptics } from './haptics';

function wrapperFor(enabled: boolean) {
  const hapticsSettings = createFakeHapticsSettings(enabled);
  return function Wrapper({ children }: { children: ReactNode }) {
    return <ServicesProvider overrides={{ hapticsSettings }}>{children}</ServicesProvider>;
  };
}

describe('haptics', () => {
  beforeEach(() => jest.clearAllMocks());

  it('play is a no-op when the switch is off', async () => {
    const { result } = await renderHook(() => useHaptics(), { wrapper: wrapperFor(false) });
    await act(async () => undefined);
    result.current.play('medium');
    result.current.play('selection');
    expect(Haptics.impactAsync).not.toHaveBeenCalled();
    expect(Haptics.selectionAsync).not.toHaveBeenCalled();
  });

  it("play calls expo-haptics with the kind's style when on", async () => {
    const { result } = await renderHook(() => useHaptics(), { wrapper: wrapperFor(true) });
    await act(async () => undefined);
    result.current.play('medium');
    result.current.play('light');
    result.current.play('selection');
    result.current.play('success');
    result.current.play('error');
    expect(Haptics.impactAsync).toHaveBeenNthCalledWith(1, Haptics.ImpactFeedbackStyle.Medium);
    expect(Haptics.impactAsync).toHaveBeenNthCalledWith(2, Haptics.ImpactFeedbackStyle.Light);
    expect(Haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(Haptics.notificationAsync).toHaveBeenNthCalledWith(
      1,
      Haptics.NotificationFeedbackType.Success,
    );
    expect(Haptics.notificationAsync).toHaveBeenNthCalledWith(
      2,
      Haptics.NotificationFeedbackType.Error,
    );
  });
});
