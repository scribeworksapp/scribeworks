import { useEffect, useState } from 'react';

// The microphones to choose from. Browsers name them only once one is in use, so the list is read while recording.
export function useMicrophones(recording: boolean) {
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);

  useEffect(() => {
    if (!recording) return;
    let current = true;
    navigator.mediaDevices.enumerateDevices().then(
      (devices) => {
        if (current) {
          setMicrophones(devices.filter((d) => d.kind === 'audioinput' && d.label !== ''));
        }
      },
      // No list means no choice to offer: the part goes on with the microphone it has.
      () => undefined,
    );
    return () => {
      current = false;
    };
  }, [recording]);

  return microphones;
}
