import { useSyncExternalStore } from 'react';
import { useTranscriptionOptions } from '../../../serverTranscription/useTranscriptionOptions';
import { useServices } from '../../../services/ServicesProvider';
import type { SearchEntry, SectionModule } from '../../../settings/types';

// SCR-1557 P1–P4: "Transcribe on the server" and the model it uses. Listed in the Languages group, before the phone's speech
// model.
// TODO: draw the switch, the model row and its sheets (P1–P4); until then the section draws nothing.
export function ServerTranscriptionSection() {
  return null;
}

// Hidden unless the server offers it to this person, or this person already has it on (so they can turn it off when the
// server stops offering it).
export function useServerTranscriptionVisible(): boolean {
  const { serverTranscriptionSettings } = useServices();
  const options = useTranscriptionOptions();
  const on = useSyncExternalStore(
    serverTranscriptionSettings.subscribe,
    () => serverTranscriptionSettings.get().on,
  );
  return options?.shown === true || on;
}

// TODO: the real rows replace this one with the section.
const search: readonly SearchEntry[] = [
  {
    rowId: 'server-transcription.on',
    title: 'Transcribe on the server',
    description: 'Let your server do the transcribing',
    keywords: ['server', 'transcription', 'model', 'cloud'],
  },
];

export const section: SectionModule = {
  Component: ServerTranscriptionSection,
  search,
  useVisible: useServerTranscriptionVisible,
};
