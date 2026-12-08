import { useEffect, useState } from 'react';
import { aiApi } from '../../../api/ai';
import type { RecordingAiView } from '../../../api/aiTypes';

// The recording's AI view; null while loading and when the server says 404 (not the owner).
export function useRecordingAi(recordingId: string): RecordingAiView | null {
  const [view, setView] = useState<RecordingAiView | null>(null);
  useEffect(() => {
    let live = true;
    aiApi
      .recording(recordingId)
      .then((next) => live && setView(next))
      .catch(() => live && setView(null));
    return () => {
      live = false;
    };
  }, [recordingId]);
  return view;
}
