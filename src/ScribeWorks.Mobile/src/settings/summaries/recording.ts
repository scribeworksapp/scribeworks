import { useCallback, useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import type { PermissionState } from '../../core/permissions/types';
import { useServices } from '../../services/ServicesProvider';
import type { GroupSummary } from '../registry';
import { useReadOnFocus } from './useReadOnFocus';

// The Recording group's one line: whether the microphone is allowed and whether the lock-screen start is on. It turns
// red when the system won't ask for the microphone again.
export function useRecordingSummary(): GroupSummary {
  const { permissions, lockStart } = useServices();
  const [mic, setMic] = useState<PermissionState | null>(null);
  const [lockStartOn, setLockStartOn] = useState<boolean | null>(null);

  // Read again when the Settings list regains focus.
  const read = useCallback(() => {
    let live = true;
    void permissions.state('microphone').then((state) => live && setMic(state));
    void lockStart.readiness().then((r) => live && setLockStartOn(r.supported && r.enabled));
    return () => {
      live = false;
    };
  }, [permissions, lockStart]);
  useReadOnFocus(read);

  // And when the app comes back to the front: the person may have changed either in system settings.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => state === 'active' && read());
    return () => sub.remove();
  }, [read]);

  return useMemo(() => {
    if (mic === null || lockStartOn === null) return { text: '', needsAction: false };
    if (mic === 'denied') return { text: 'Microphone not allowed', needsAction: true };
    const micText = mic === 'allowed' ? 'Mic allowed' : 'Mic not allowed yet';
    return {
      text: `${micText} · lock-screen start ${lockStartOn ? 'on' : 'off'}`,
      needsAction: false,
    };
  }, [mic, lockStartOn]);
}
