import { useState } from 'react';
import type {
  SharedVoiceView,
  VoiceConsent,
  VoiceProfilePage,
} from '../../../api/voiceProfileTypes';
import { ConsentDialog } from './ConsentDialog';
import { SharedConsentDialog } from './SharedConsentDialog';

export type SharedConsentLog = { agreed: string[]; signed: VoiceProfilePage[]; closed: number };

// A button that opens W5 or W6, so a spec can check where focus goes back to. The log is read from the page.
export function SharedConsentStory({
  dialog,
  consent,
  shared,
}: {
  dialog: 'create' | 'sign';
  consent: VoiceConsent;
  shared: SharedVoiceView;
}) {
  const [open, setOpen] = useState(false);
  const [log, setLog] = useState<SharedConsentLog>({ agreed: [], signed: [], closed: 0 });
  const close = () => {
    setOpen(false);
    setLog((l) => ({ ...l, closed: l.closed + 1 }));
  };
  return (
    <>
      <button type="button" onClick={() => setOpen(true)}>
        Open consent
      </button>
      <output data-testid="log">{JSON.stringify(log)}</output>
      {open && dialog === 'create' && (
        <ConsentDialog
          consent={consent}
          shared={shared}
          onAgreed={(id) => setLog((l) => ({ ...l, agreed: [...l.agreed, id] }))}
          onClose={close}
        />
      )}
      {open && dialog === 'sign' && (
        <SharedConsentDialog
          shared={shared}
          onSigned={(page) => setLog((l) => ({ ...l, signed: [...l.signed, page] }))}
          onClose={close}
        />
      )}
    </>
  );
}
