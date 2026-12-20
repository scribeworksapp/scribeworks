import { useState } from 'react';
import { signShared } from '../../../api/voiceProfile';
import type { SharedVoiceView, VoiceProfilePage } from '../../../api/voiceProfileTypes';
import { Dialog } from '../../../components/Dialog';
import { LockIcon } from '../../../components/icons';
import { ConsentActions } from './ConsentActions';
import { consentError } from './consentErrors';
import { SharedConsentBody } from './SharedConsentBody';
import { SignNameField } from './SignNameField';

export type SharedConsentDialogProps = {
  shared: SharedVoiceView;
  // The page the server answers with once the person has signed.
  onSigned: (page: VoiceProfilePage) => void;
  onClose: () => void;
};

// W6: someone with a voice profile already signs for being named in colleagues' recordings. The same print is used.
export function SharedConsentDialog({ shared, onSigned, onClose }: SharedConsentDialogProps) {
  const block = shared.consent;
  const [agreed, setAgreed] = useState(false);
  const [livesOutside, setLivesOutside] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signedName = name.trim();
  const ready = agreed && livesOutside && signedName !== '';

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      onSigned(
        await signShared({
          version: block.version,
          agreed: true,
          livesOutside: true,
          signedName,
          locale: navigator.language,
          client: 'web',
        }),
      );
    } catch (e) {
      setError(consentError(e instanceof Error ? e.message : '', true));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      title={block.title}
      titleIcon={<LockIcon className="size-4.5" />}
      className="max-w-[600px]!"
      onClose={onClose}
    >
      <form
        className="grid gap-3"
        data-testid="shared-consent-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void submit();
        }}
      >
        <SharedConsentBody
          block={block}
          intro={block.intro}
          agreed={agreed}
          livesOutside={livesOutside}
          onAgreed={setAgreed}
          onLivesOutside={setLivesOutside}
        />
        <SignNameField label={block.signLabel} value={name} onChange={setName} />
        {error && (
          <p role="alert" className="text-meta text-danger">
            {error}
          </p>
        )}
        <ConsentActions agreeLabel={block.agreeLabel} disabled={!ready || busy} onClose={onClose} />
      </form>
    </Dialog>
  );
}
