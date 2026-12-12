import { useEffect, useState } from 'react';
import { createFakeSpeakersApi } from '../../src/core/speakers/fakeSpeakersApi';
import type { SpeakerRow } from '../../src/core/speakers/SpeakersApi';
import { NameSpeakerSheet } from '../../src/screens/recording/speakers/NameSpeakerSheet';

const api = createFakeSpeakersApi();

// S3: the name-a-speaker sheet for the unnamed speaker, with no audio (the harness has none).
export default function NameSpeakerSheetScenario() {
  const [speaker, setSpeaker] = useState<SpeakerRow | null>(null);
  useEffect(() => {
    void api.get('server-1').then(({ speakers }) => {
      setSpeaker(speakers.rows.find((r) => r.name === null) ?? speakers.rows[0]);
    });
  }, []);
  return (
    <NameSpeakerSheet
      speaker={speaker}
      audio={{ localUri: null, remoteUrl: null }}
      names={(prefix) => api.names(prefix)}
      onSave={async () => undefined}
      onClose={() => undefined}
    />
  );
}
