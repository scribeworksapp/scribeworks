import { useState } from 'react';
import { cancelInvite, reissueInviteLink } from '../../../api/adminInvites';
import type { OpenInvite } from '../../../api/peopleTypes';

type Props = {
  invite: OpenInvite;
  onDone: () => void;
  onError: (e: unknown) => void;
};

// Copy link makes a new link (D13), so it asks first; Cancel removes the invite.
export function InviteRowActions({ invite, onDone, onError }: Props) {
  const [step, setStep] = useState<'idle' | 'confirm' | 'copied'>('idle');
  const [shown, setShown] = useState<string | null>(null);

  async function reissue() {
    setShown(null);
    try {
      const link = await reissueInviteLink(invite.id);
      try {
        await navigator.clipboard.writeText(link.url);
        setStep('copied');
      } catch {
        // The browser refused the clipboard: show the link to copy by hand.
        setShown(link.url);
        setStep('idle');
      }
      onDone();
    } catch (e) {
      setStep('idle');
      onError(e);
    }
  }

  async function cancel() {
    try {
      await cancelInvite(invite.id);
      onDone();
    } catch (e) {
      onError(e);
    }
  }

  if (step === 'confirm') {
    return (
      <span className="inline-flex flex-wrap items-center justify-end gap-2">
        <span>This makes a new link. The one you sent before stops working.</span>
        <button type="button" className="font-bold text-signal-text" onClick={() => void reissue()}>
          Make new link
        </button>
        <button type="button" className="btn-ghost" onClick={() => setStep('idle')}>
          Keep old link
        </button>
      </span>
    );
  }
  return (
    <span className="inline-flex flex-wrap items-center justify-end gap-3">
      {shown && (
        <input
          readOnly
          aria-label={`New link for ${invite.email}`}
          value={shown}
          className="field w-56"
          onFocus={(e) => e.currentTarget.select()}
        />
      )}
      {step === 'copied' && <span role="status">Link copied</span>}
      <button
        type="button"
        className="font-bold text-signal-text"
        onClick={() => setStep('confirm')}
      >
        Copy link
      </button>
      <button type="button" className="font-bold text-signal-text" onClick={() => void cancel()}>
        Cancel
      </button>
    </span>
  );
}
