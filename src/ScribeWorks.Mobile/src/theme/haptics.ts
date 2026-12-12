import * as Haptics from 'expo-haptics';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useServices } from '../services/ServicesProvider';

export type HapticKind = 'medium' | 'light' | 'selection' | 'success' | 'error';

function fire(kind: HapticKind): Promise<void> {
  switch (kind) {
    case 'medium':
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    case 'light':
      return Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
    case 'selection':
      return Haptics.selectionAsync();
    case 'success':
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
    case 'error':
      return Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error);
  }
}

// The app switch (Settings › Recording, D8). On until the person turns it off.
export function useHapticsSetting(): { enabled: boolean; setEnabled(on: boolean): Promise<void> } {
  const { hapticsSettings } = useServices();
  const [enabled, setEnabledState] = useState(true);
  useEffect(() => {
    let live = true;
    const read = () =>
      void hapticsSettings.isEnabled().then((on) => {
        if (live) setEnabledState(on);
      });
    read();
    const unsubscribe = hapticsSettings.subscribe(read);
    return () => {
      live = false;
      unsubscribe();
    };
  }, [hapticsSettings]);
  const setEnabled = useCallback(
    (on: boolean) => hapticsSettings.setEnabled(on),
    [hapticsSettings],
  );
  return { enabled, setEnabled };
}

// A no-op when the app switch is off. Never throws: a phone without a haptic engine just stays quiet.
export function useHaptics(): { play(kind: HapticKind): void } {
  const { enabled } = useHapticsSetting();
  const play = useCallback(
    (kind: HapticKind) => {
      if (!enabled) return;
      try {
        fire(kind).catch(() => undefined);
      } catch {
        // No haptic engine: stay quiet.
      }
    },
    [enabled],
  );
  // The same object until the switch changes, so a toaster or effect that lists it doesn't rerun on every render.
  return useMemo(() => ({ play }), [play]);
}
