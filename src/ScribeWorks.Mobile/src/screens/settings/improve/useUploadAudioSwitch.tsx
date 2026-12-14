import { useState, type ReactNode } from 'react';
import { useServices } from '../../../services/ServicesProvider';
import { useToast } from '../../../theme';
import { improveSaveFailed } from './ImproveRow';
import { AskedFirst, useImproveStore } from './improveStore';
import { TurnOffAudioSheet } from './TurnOffAudioSheet';

// The Upload audio switch with the P5 question: turning it off while the account has joined asks first, and turns Help
// improve transcription off for the account too (D23). A phone with Upload audio already off, or an account that hasn't
// joined, asks nothing. `sheet` goes next to the row; `onChange` and `onError` go on its Toggle.
export function useUploadAudioSwitch(): {
  onChange: (next: boolean) => Promise<void>;
  onError: (error: unknown) => void;
  sheet: ReactNode;
} {
  const { uploadSettings } = useServices();
  const toast = useToast();
  const { store } = useImproveStore();
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);

  const turnBothOff = async () => {
    setBusy(true);
    try {
      // The account first: if that fails, both stay on rather than leaving an account joined without audio.
      await store.set(false);
      await uploadSettings.set({ uploadAudio: false });
      setAsking(false);
    } catch {
      toast.show(improveSaveFailed, { tone: 'error' });
    } finally {
      setBusy(false);
    }
  };

  return {
    onChange: async (next) => {
      const view = store.get();
      if (!next && view?.shown && view.joined) {
        setAsking(true);
        throw new AskedFirst();
      }
      await uploadSettings.set({ uploadAudio: next });
    },
    onError: (error) => {
      if (!(error instanceof AskedFirst)) toast.show(improveSaveFailed, { tone: 'error' });
    },
    sheet: (
      <TurnOffAudioSheet
        open={asking}
        busy={busy}
        onTurnBothOff={() => void turnBothOff()}
        onKeep={() => !busy && setAsking(false)}
      />
    ),
  };
}
