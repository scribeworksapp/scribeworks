import { useSyncExternalStore } from 'react';
import type {
  SpeechModelOption,
  TranscriptionOptions,
} from '../../../../core/transcription/TranscriptionApi';
import type { ServerTranscriptionSettingsValue } from '../../../../core/transcription/ServerTranscriptionSettings';
import { chosenModel } from '../../../../serverTranscription/chosenModel';
import { useTranscriptionOptions } from '../../../../serverTranscription/useTranscriptionOptions';
import { useServices } from '../../../../services/ServicesProvider';

export interface ServerTranscriptionState {
  // What the server offers; null until it has answered this sign-in once.
  options: TranscriptionOptions | null;
  setting: ServerTranscriptionSettingsValue;
  // The model a recording made now would ask for: the same answer the stamp gets. Null when none can be used.
  chosen: SpeechModelOption | null;
  // The server is offered and this person has it on.
  active: boolean;
  // A recording made now is transcribed by the server.
  inEffect: boolean;
}

export function useServerTranscription(): ServerTranscriptionState {
  const { serverTranscriptionSettings } = useServices();
  const options = useTranscriptionOptions();
  const setting = useSyncExternalStore(
    serverTranscriptionSettings.subscribe,
    serverTranscriptionSettings.get,
  );
  const chosen = chosenModel(options, setting.model);
  const active = options?.shown === true && setting.on;
  return { options, setting, chosen, active, inEffect: active && chosen !== null };
}
