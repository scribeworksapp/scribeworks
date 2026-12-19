import { consentParts } from '@scribeworks/core';
import { useState } from 'react';
import { giveConsent } from '../../../api/voiceProfile';
import type { SharedVoiceView, VoiceConsent } from '../../../api/voiceProfileTypes';
import { Dialog } from '../../../components/Dialog';
import { ExternalLinkIcon, LockIcon } from '../../../components/icons';
import { LawLink } from './LawLink';

export type ConsentDialogProps = {
  consent: VoiceConsent;
  // The choice to be named in colleagues' recordings; null when there is none to offer. Not used here yet.
  shared: SharedVoiceView | null;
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
        <div className="grid gap-2 text-meta text-ink-dim">
          {consent.paragraphs.map((p, index) => (
            <p key={p}>
              {consentParts(p, index === 0).map(({ text, bold }) =>
                bold ? <b key={text}>{text}</b> : text,
              )}
            </p>
          ))}
          <p className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
            <LawLink href={consent.lawUrl} icon />
            {consent.policyUrl && (
              <a
                className="inline-flex items-center gap-1 font-semibold text-signal-text"
                href={consent.policyUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <ExternalLinkIcon className="size-3.5" />
                This server&apos;s retention policy
              </a>
            )}
          </p>
        </div>
        <label className="flex items-start gap-2 text-meta text-ink-dim">
          <input
            type="checkbox"
            className="brand-checkbox"
            checked={ticked}
            onChange={(e) => setTicked(e.target.checked)}
          />
          <span>{consent.tickLabel}</span>
        </label>
        <label className="grid gap-1.5 text-ink-muted">
          <span className="text-[11px] font-bold tracking-wider text-ink-faint uppercase">
            {consent.signLabel}
          </span>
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
        <div className="flex flex-wrap items-center justify-end gap-2 sm:flex-nowrap">
          <span className="basis-full text-xs text-ink-muted sm:flex-1 sm:basis-0">
            You can download what you signed from Settings.
          </span>
          <button type="button" className="btn-ghost shrink-0" onClick={onClose}>
            Not now
          </button>
          <button type="submit" className="btn-signal shrink-0" disabled={!ready || busy}>
            {consent.agreeLabel}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
