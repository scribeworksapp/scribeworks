import { useCallback, useEffect, useRef, useState } from 'react';

export type MicState = 'idle' | 'asking' | 'recording' | 'denied' | 'unsupported';

// Opus in webm or ogg where the browser can, mp4 on Safari.
const MIME_TYPES = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4'];

// How often the level is read while recording.
export const LEVEL_SAMPLE_MS = 100;

// Records one chunk of the microphone. start() asks for the mic (the one picked, where it is still there) and records; stop() resolves with the audio.
export function useMicChunk() {
  const [state, setState] = useState<MicState>('idle');
  // Every level (percent) read since this chunk started, oldest first.
  const [levels, setLevels] = useState<number[]>([]);
  // The microphone in use, as the browser names it.
  const [deviceId, setDeviceId] = useState<string | undefined>(undefined);
  const mounted = useRef(true);
  const stream = useRef<MediaStream | null>(null);
  const recorder = useRef<MediaRecorder | null>(null);
  const parts = useRef<Blob[]>([]);
  const meter = useRef<{ timer: ReturnType<typeof setInterval>; context: AudioContext } | null>(
    null,
  );

  const release = useCallback(() => {
    if (meter.current) {
      clearInterval(meter.current.timer);
      void meter.current.context.close().catch(() => undefined);
      meter.current = null;
    }
    stream.current?.getTracks().forEach((track) => track.stop());
    stream.current = null;
  }, []);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      const active = recorder.current;
      if (active) {
        active.ondataavailable = null;
        active.onstop = null;
        if (active.state !== 'inactive') active.stop();
      }
      recorder.current = null;
      release();
    };
  }, [release]);

  const start = useCallback(async (picked?: string) => {
    if (typeof MediaRecorder === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setState('unsupported');
      return;
    }
    setState('asking');
    let granted: MediaStream;
    try {
      granted = await navigator.mediaDevices.getUserMedia({
        audio: picked === undefined ? true : { deviceId: picked },
      });
    } catch (error) {
      setState(
        error instanceof DOMException && error.name === 'NotAllowedError'
          ? 'denied'
          : 'unsupported',
      );
      return;
    }
    // The prompt was still open when the component went away: nothing will stop these tracks later.
    if (!mounted.current) {
      granted.getTracks().forEach((track) => track.stop());
      return;
    }
    stream.current = granted;
    setDeviceId(granted.getTracks()[0]?.getSettings().deviceId);
    setLevels([]);
    const mimeType = MIME_TYPES.find((type) => MediaRecorder.isTypeSupported(type));
    const next = new MediaRecorder(granted, mimeType ? { mimeType } : undefined);
    parts.current = [];
    next.ondataavailable = (event) => {
      if (event.data.size > 0) parts.current.push(event.data);
    };
    recorder.current = next;
    if (typeof AudioContext !== 'undefined') {
      const context = new AudioContext();
      const analyser = context.createAnalyser();
      analyser.fftSize = 1024;
      context.createMediaStreamSource(granted).connect(analyser);
      const samples = new Uint8Array(analyser.fftSize);
      const timer = setInterval(() => {
        analyser.getByteTimeDomainData(samples);
        let peak = 0;
        for (const sample of samples) peak = Math.max(peak, Math.abs(sample - 128));
        const level = Math.min(100, Math.round((peak / 128) * 100));
        setLevels((heard) => [...heard, level]);
      }, LEVEL_SAMPLE_MS);
      meter.current = { timer, context };
    }
    next.start();
    setState('recording');
  }, []);

  const stop = useCallback(
    () =>
      new Promise<Blob>((resolve, reject) => {
        const active = recorder.current;
        if (!active || active.state === 'inactive') {
          reject(new Error('Not recording'));
          return;
        }
        active.onstop = () => {
          const blob = new Blob(parts.current, { type: active.mimeType });
          parts.current = [];
          recorder.current = null;
          release();
          setLevels([]);
          setState('idle');
          resolve(blob);
        };
        active.stop();
      }),
    [release],
  );

  return { state, levels, deviceId, start, stop };
}
