// @vitest-environment jsdom
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { useMicChunk } from './useMicChunk';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

class FakeRecorder {
  static supported = ['audio/ogg;codecs=opus', 'audio/mp4'];
  static isTypeSupported = (type: string) => FakeRecorder.supported.includes(type);
  state: 'inactive' | 'recording' = 'inactive';
  mimeType: string;
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  constructor(
    public stream: MediaStream,
    options?: { mimeType?: string },
  ) {
    this.mimeType = options?.mimeType ?? '';
  }
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    this.ondataavailable?.({ data: new Blob(['abc'], { type: this.mimeType }) });
    this.onstop?.();
  }
}

type Mic = ReturnType<typeof useMicChunk>;

function setMediaDevices(value: unknown) {
  Object.defineProperty(navigator, 'mediaDevices', { value, configurable: true });
}

describe('useMicChunk', () => {
  let mic: Mic;
  let stopTrack: ReturnType<typeof vi.fn>;

  function Probe() {
    mic = useMicChunk();
    return null;
  }

  async function mount() {
    const root = createRoot(document.createElement('div'));
    await act(async () => root.render(createElement(Probe)));
    return root;
  }

  beforeEach(() => {
    stopTrack = vi.fn();
    vi.stubGlobal('MediaRecorder', FakeRecorder);
    setMediaDevices({
      getUserMedia: async () => ({
        getTracks: () => [{ stop: stopTrack, getSettings: () => ({ deviceId: 'mic-1' }) }],
      }),
    });
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    setMediaDevices(undefined);
  });

  test('denied', async () => {
    setMediaDevices({
      getUserMedia: async () => {
        throw new DOMException('no', 'NotAllowedError');
      },
    });
    await mount();
    await act(async () => mic.start());
    expect(mic.state).toBe('denied');
  });

  test('unsupported', async () => {
    vi.stubGlobal('MediaRecorder', undefined);
    await mount();
    await act(async () => mic.start());
    expect(mic.state).toBe('unsupported');

    vi.stubGlobal('MediaRecorder', FakeRecorder);
    setMediaDevices(undefined);
    await act(async () => mic.start());
    expect(mic.state).toBe('unsupported');
  });

  test("stop resolves a Blob of the recorder's type", async () => {
    await mount();
    await act(async () => mic.start());
    expect(mic.state).toBe('recording');
    expect(mic.levels).toEqual([]);
    expect(mic.deviceId).toBe('mic-1');

    let blob: Blob | undefined;
    await act(async () => {
      blob = await mic.stop();
    });
    expect(blob?.type).toBe('audio/ogg;codecs=opus');
    expect(blob?.size).toBe(3);
    expect(mic.state).toBe('idle');
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });

  test('start asks for the picked microphone, or any', async () => {
    const asked: unknown[] = [];
    setMediaDevices({
      getUserMedia: async (constraints: unknown) => {
        asked.push(constraints);
        return { getTracks: () => [{ stop: stopTrack, getSettings: () => ({}) }] };
      },
    });
    await mount();
    await act(async () => mic.start());
    await act(async () => void (await mic.stop()));
    await act(async () => mic.start('mic-2'));
    expect(asked).toEqual([{ audio: true }, { audio: { deviceId: 'mic-2' } }]);
  });

  test('unmount stops the tracks', async () => {
    const root = await mount();
    await act(async () => mic.start());
    expect(stopTrack).not.toHaveBeenCalled();
    await act(async () => root.unmount());
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });

  test('unmount while the prompt is open stops the granted tracks', async () => {
    let grant: (stream: unknown) => void = () => undefined;
    setMediaDevices({
      getUserMedia: () => new Promise((resolve) => (grant = resolve)),
    });
    const root = await mount();
    let starting: Promise<void> = Promise.resolve();
    await act(async () => {
      starting = mic.start();
    });
    expect(mic.state).toBe('asking');
    await act(async () => root.unmount());
    expect(stopTrack).not.toHaveBeenCalled();

    await act(async () => {
      grant({ getTracks: () => [{ stop: stopTrack, getSettings: () => ({ deviceId: 'mic-1' }) }] });
      await starting;
    });
    expect(stopTrack).toHaveBeenCalledTimes(1);
  });
});
