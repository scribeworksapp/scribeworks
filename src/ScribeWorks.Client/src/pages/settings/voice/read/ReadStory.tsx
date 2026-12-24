import { useState } from 'react';
import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { ReadPassageFlow } from '../ReadPassageFlow';
import { TestVoicePanel } from '../TestVoicePanel';

const goldens = import.meta.glob<VoiceProfilePage>(
  '../../../../../../contracts/voice-profiles/voice-profile-page-ready.json',
  { eager: true, import: 'default' },
);
const readyPage = Object.values(goldens)[0];

export const storyConsentId = 'consent-1';

// Each take is different audio, so a spec can tell a re-sent Blob from a new recording.
let takes = 0;

class FakeRecorder {
  static isTypeSupported = () => true;
  state: 'inactive' | 'recording' = 'inactive';
  mimeType = 'audio/webm';
  ondataavailable: ((event: { data: Blob }) => void) | null = null;
  onstop: (() => void) | null = null;
  start() {
    this.state = 'recording';
  }
  stop() {
    this.state = 'inactive';
    takes += 1;
    this.ondataavailable?.({ data: new Blob([`take-${takes}`], { type: this.mimeType }) });
    this.onstop?.();
  }
}

// Swaps the browser's microphone and recorder for fakes, so a spec can drive recording with page.clock.
function fakeMic(mic: 'granted' | 'denied' | 'unsupported') {
  takes = 0;
  const win = window as unknown as Record<string, unknown>;
  // No level meter: the fake stream has no audio to read.
  win.AudioContext = undefined;
  if (mic === 'unsupported') {
    win.MediaRecorder = undefined;
    return;
  }
  win.MediaRecorder = FakeRecorder;
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: {
      getUserMedia: async (constraints: MediaStreamConstraints) => {
        if (mic === 'denied') throw new DOMException('Permission denied', 'NotAllowedError');
        const deviceId =
          typeof constraints.audio === 'object' ? String(constraints.audio.deviceId) : 'mic-1';
        return {
          getTracks: () => [{ stop: () => undefined, getSettings: () => ({ deviceId }) }],
        };
      },
      enumerateDevices: async () => [
        { kind: 'audioinput', deviceId: 'mic-1', label: 'MacBook Pro Microphone' },
        { kind: 'audioinput', deviceId: 'mic-2', label: 'USB Microphone' },
        { kind: 'audiooutput', deviceId: 'speaker-1', label: 'MacBook Pro Speakers' },
      ],
    },
  });
}

export type ReadStoryProps = {
  panel: 'read' | 'test';
  mic?: 'granted' | 'denied' | 'unsupported';
};

// Mounts the read flow or the Test it panel with a fake microphone. The calls the parent would get are listed in
// read-story-calls.
export function ReadStory({ panel, mic = 'granted' }: ReadStoryProps) {
  useState(() => fakeMic(mic));
  const [calls, setCalls] = useState<string[]>([]);
  const record = (call: string) => setCalls((all) => [...all, call]);
  return (
    <div>
      {panel === 'read' ? (
        <ReadPassageFlow
          page={readyPage}
          consentId={storyConsentId}
          onDone={(page) => record(`onDone ${page.state}`)}
          onClose={() => record('onClose')}
        />
      ) : (
        <TestVoicePanel onClose={() => record('onClose')} />
      )}
      <ul data-testid="read-story-calls">
        {calls.map((call, index) => (
          <li key={index}>{call}</li>
        ))}
      </ul>
    </div>
  );
}
