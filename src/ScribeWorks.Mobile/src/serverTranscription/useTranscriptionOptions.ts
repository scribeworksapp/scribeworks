import { useEffect, useState } from 'react';
import type { TranscriptionOptions } from '../core/transcription/TranscriptionApi';
import { useServices } from '../services/ServicesProvider';

// What the server offers this person, redrawn when it changes and read again each time a screen using it opens. Null until
// the server has answered once.
export function useTranscriptionOptions(): TranscriptionOptions | null {
  const { transcriptionOptions } = useServices();
  const [, rerender] = useState(0);
  useEffect(() => {
    const off = transcriptionOptions.subscribe(() => rerender((n) => n + 1));
    void transcriptionOptions.refresh().catch(() => {});
    return off;
  }, [transcriptionOptions]);
  return transcriptionOptions.get();
}
