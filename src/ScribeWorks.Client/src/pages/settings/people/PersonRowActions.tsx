import { useRef, useState } from 'react';
import type { PersonRow } from '../../../api/peopleTypes';

type Props = {
  person: PersonRow;
  onApprove: () => void;
  onReject: () => void;
};

// Waiting: Approve and Reject (Reject asks first). Disabled: Enable. Active: a menu with Disable, except for you.
export function PersonRowActions({ person, onApprove, onReject }: Props) {
  const [step, setStep] = useState<'idle' | 'reject' | 'menu'>('idle');
  const trigger = useRef<HTMLButtonElement>(null);

  // Every action closes whatever was open, so the reloaded row starts from idle.
  const done = (action: () => void) => () => {
    setStep('idle');
    action();
  };
  const closeMenu = () => {
    setStep('idle');
    trigger.current?.focus();
  };

  if (step === 'reject') {
    return (
      <span className="inline-flex items-center gap-2">
        <span>Reject {person.name}?</span>
        <button type="button" className="font-bold text-danger" onClick={done(onReject)}>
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
      <button type="button" className="font-bold text-signal-text" onClick={done(onApprove)}>
        Enable
      </button>
    );
  }
  if (person.status === 'waiting') {
    return (
      <span className="inline-flex items-center gap-3">
        <button type="button" className="btn-ghost" onClick={done(onApprove)}>
          Approve
        </button>
        <button type="button" className="font-bold text-danger" onClick={() => setStep('reject')}>
          Reject
        </button>
      </span>
    );
  }
  if (person.isYou) return null;
  return (
    <span
      className="relative inline-block"
      onBlur={(e) => {
        // Focus left the trigger and the menu: close, so no menu is left open behind the user.
        if (!e.currentTarget.contains(e.relatedTarget)) setStep('idle');
      }}
    >
      <button
        ref={trigger}
        type="button"
        aria-label={`More actions for ${person.name}`}
        aria-haspopup="menu"
        aria-expanded={step === 'menu'}
        className="px-2 font-bold text-ink-muted"
        onClick={() => setStep(step === 'menu' ? 'idle' : 'menu')}
      >
        ⋯
      </button>
      {step === 'menu' && (
        <div
          role="menu"
          aria-label={`Actions for ${person.name}`}
          className="panel absolute right-0 z-10 mt-1 grid min-w-28 p-1 text-left"
          onKeyDown={(e) => {
            if (e.key === 'Escape') closeMenu();
          }}
        >
          <button
            type="button"
            role="menuitem"
            autoFocus
            className="rounded px-3 py-1.5 text-left font-bold text-danger"
            onClick={done(onReject)}
          >
            Disable
          </button>
        </div>
      )}
    </span>
  );
}
