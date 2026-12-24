import { useState } from 'react';
import { giveConsent } from '../../../api/voiceProfile';
import type { SharedVoiceView, VoiceConsent } from '../../../api/voiceProfileTypes';
import { Dialog } from '../../../components/Dialog';
import { LockIcon } from '../../../components/icons';
import { ConsentActions } from './ConsentActions';
import { ConsentChoice, type ConsentChoiceValue } from './ConsentChoice';
import { consentError } from './consentErrors';
import { ConsentLinks } from './ConsentLinks';
import { ConsentParagraph } from './ConsentParagraph';
import { ConsentTick } from './ConsentTick';
import { SharedConsentBody } from './SharedConsentBody';
import { SignNameField } from './SignNameField';

export type ConsentDialogProps = {
  consent: VoiceConsent;
  // The choice to be named in colleagues' recordings; null when there is none to offer, which gives the single consent.
  shared: SharedVoiceView | null;
  onAgreed: (consentId: string) => void;
  onClose: () => void;
};

const opensOnEveryone = (shared: SharedVoiceView | null) =>
  shared !== null && shared.state !== 'own';

// W2: the signed consent, and with `shared` W5: the same with a choice of where the person is named.
// The words come from the server; the links, footnote and "Not now" are ours.
export function ConsentDialog({ consent, shared, onAgreed, onClose }: ConsentDialogProps) {
  const [choice, setChoice] = useState<ConsentChoiceValue>(
    opensOnEveryone(shared) ? 'everyone' : 'own',
  );
  const [ticked, setTicked] = useState(false);
  const [sharedAgreed, setSharedAgreed] = useState(false);
  const [livesOutside, setLivesOutside] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const everyone = shared !== null && choice === 'everyone';
  const signedName = name.trim();
  const ready = ticked && (!everyone || (sharedAgreed && livesOutside)) && signedName !== '';

  const pick = (next: ConsentChoiceValue) => {
    if (next === choice) return;
    setChoice(next);
    setTicked(false);
    setSharedAgreed(false);
    setLivesOutside(false);
    setError(null);
  };

  const submit = async () => {
    setBusy(true);
    setError(null);
    try {
      const { consentId } = await giveConsent({
        version: consent.version,
        agreed: true,
        signedName,
        locale: navigator.language,
        client: 'web',
        ...(everyone && {
          shared: { version: shared.consent.version, agreed: true, livesOutside: true },
        }),
      });
      onAgreed(consentId);
    } catch (e) {
      setError(consentError(e instanceof Error ? e.message : '', everyone));
    } finally {
      setBusy(false);
    }
  };

  const agreeTick = <ConsentTick label={consent.tickLabel} checked={ticked} onChange={setTicked} />;

  return (
    <Dialog
      title={consent.title}
      titleIcon={<LockIcon className="size-4.5" />}
      className="max-w-[600px]!"
      onClose={onClose}
    >
      <form
        className="grid gap-3"
        data-testid="consent-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void submit();
        }}
      >
        {shared && <ConsentChoice value={choice} onChange={pick} />}
        {everyone ? (
          <SharedConsentBody
            block={shared.consent}
            intro={shared.consent.createIntro}
            agreed={sharedAgreed}
            livesOutside={livesOutside}
            onAgreed={setSharedAgreed}
            onLivesOutside={setLivesOutside}
            leadTicks={agreeTick}
            residenceHelp={shared.consent.residenceHelp}
          />
        ) : (
          <>
            <div className="grid gap-2 text-meta text-ink-dim">
              {consent.paragraphs.map((p, index) => (
                <ConsentParagraph key={p} text={p} opening={index === 0} />
              ))}
              <ConsentLinks lawUrl={consent.lawUrl} policyUrl={consent.policyUrl} />
            </div>
            {agreeTick}
          </>
        )}
        <SignNameField label={consent.signLabel} value={name} onChange={setName} />
        {error && (
          <p role="alert" className="text-meta text-danger">
            {error}
          </p>
        )}
        <ConsentActions
          note="You can download what you signed from Settings."
          agreeLabel={consent.agreeLabel}
          disabled={!ready || busy}
          onClose={onClose}
        />
      </form>
    </Dialog>
  );
}
