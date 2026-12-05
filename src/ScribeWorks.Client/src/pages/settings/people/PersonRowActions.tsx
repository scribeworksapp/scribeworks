import { useState } from 'react';
import type { PersonRow } from '../../../api/peopleTypes';

type Props = {
  person: PersonRow;
  onApprove: () => void;
  onReject: () => void;
};

// Waiting: Approve and Reject (Reject asks first). Disabled: Enable. Active: a menu with Disable, except for you.
export function PersonRowActions({ person, onApprove, onReject }: Props) {
  const [step, setStep] = useState<'idle' | 'reject' | 'menu'>('idle');

  if (step === 'reject') {
    return (
      <span className="inline-flex items-center gap-2">
        <span>Reject {person.name}?</span>
        <button type="button" className="font-bold text-danger" onClick={onReject}>
          Yes, reject
        </button>
        <button type="button" className="btn-ghost" onClick={() => setStep('idle')}>
          Cancel
        </button>
      </span>
    );
  }
  if (person.status === 'disabled') {
    return (
      <button type="button" className="font-bold text-signal-text" onClick={onApprove}>
        Enable
      </button>
    );
  }
  if (person.status === 'waiting') {
    return (
      <span className="inline-flex items-center gap-3">
        <button type="button" className="btn-ghost" onClick={onApprove}>
          Approve
        </button>
        <button type="button" className="font-bold text-danger" onClick={() => setStep('reject')}>
          Reject
        </button>
      </span>
    );
  }
  if (person.isYou) return null;
  return step === 'menu' ? (
    <span className="inline-flex items-center gap-2">
      <button type="button" className="font-bold text-danger" onClick={onReject}>
        Disable
      </button>
      <button type="button" className="btn-ghost" onClick={() => setStep('idle')}>
        Close
      </button>
    </span>
  ) : (
    <button
      type="button"
      aria-label={`More actions for ${person.name}`}
      aria-haspopup="menu"
      className="px-2 font-bold text-ink-muted"
      onClick={() => setStep('menu')}
    >
      ⋯
    </button>
  );
}
