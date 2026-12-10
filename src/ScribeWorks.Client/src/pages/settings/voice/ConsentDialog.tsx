import { useState } from 'react';
import { giveConsent } from '../../../api/voiceProfile';
import type { VoiceConsent } from '../../../api/voiceProfileTypes';
import { FileIcon } from '../../../components/icons';
import { Dialog } from '../../../components/Dialog';

export type ConsentDialogProps = {
  consent: VoiceConsent;
  onAgreed: (consentId: string) => void;
  onClose: () => void;
};

const ERRORS: Record<string, string> = {
  consent_incomplete: 'Tick the box and type your full name to sign.',
  consent_outdated:
    'The consent text has just changed. Close this and open it again to read the new text.',
  voice_profiles_off: 'Voice profiles were turned off on this server.',
};
const FALLBACK_ERROR = "Couldn't send your consent. Check your connection and try again.";

// W2: the signed consent. The words come from the server; the links, footnote and "Not now" are ours.
export function ConsentDialog({ consent, onAgreed, onClose }: ConsentDialogProps) {
  const [ticked, setTicked] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signedName = name.trim();
  const ready = ticked && signedName !== '';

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
      });
      onAgreed(consentId);
    } catch (e) {
      const code = e instanceof Error ? e.message : '';
      setError(ERRORS[code] ?? FALLBACK_ERROR);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog title={consent.title} onClose={onClose}>
      <form
        className="grid gap-3"
        data-testid="consent-dialog"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready && !busy) void submit();
        }}
      >
        <div className="grid gap-2 text-meta text-ink-muted">
          {consent.paragraphs.map((p) => (
            <p key={p}>{p}</p>
          ))}
          <p className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
            <a
              className="inline-flex items-center gap-1 font-bold text-signal-text"
              href={consent.lawUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <FileIcon className="size-4" />
              Voice profiles and the law
            </a>
            {consent.policyUrl && (
              <a
                className="font-bold text-signal-text"
                href={consent.policyUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                This server&apos;s retention policy
              </a>
            )}
          </p>
        </div>
        <label className="flex items-start gap-2 text-ink">
          <input
            type="checkbox"
            className="mt-1"
            checked={ticked}
            onChange={(e) => setTicked(e.target.checked)}
          />
          <span>{consent.tickLabel}</span>
        </label>
        <label className="grid gap-1.5 text-ink-muted">
          <span className="text-xs font-bold tracking-wider uppercase">{consent.signLabel}</span>
          <input
            className="field"
            value={name}
            autoComplete="name"
            onChange={(e) => setName(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="text-meta text-danger">
            {error}
          </p>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <span className="grow text-meta text-ink-faint">
            You can download what you signed from Settings.
          </span>
          <button type="button" className="btn-ghost" onClick={onClose}>
            Not now
          </button>
          <button type="submit" className="btn-signal" disabled={!ready || busy}>
            {consent.agreeLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
