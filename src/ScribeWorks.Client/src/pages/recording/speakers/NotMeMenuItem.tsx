import { useState } from 'react';
import type { SpeakerRow } from '../../../api/recordingsTypes';
import { setIsMe, unmatchSpeaker } from '../../../api/speakers';
import { Icon } from '../../../components/icons/Icon';
import { isMeErrorText } from './IsThisYou';
import { useSpeakerActions } from './SpeakerActions';
import { testIds } from './testIds';

function XMarkIcon() {
  return (
    <Icon size={13} aria-hidden="true" className="mt-1">
      <path d="M6 6l12 12M18 6 6 18" />
    </Icon>
  );
}

// The ⋯ menu's "Not me", on a matched speaker only. onClose closes the menu; a failure leaves it open.
export function NotMeMenuItem({
  row,
  onClose,
  onUndone,
}: {
  row: SpeakerRow;
  onClose: () => void;
  onUndone: () => void;
}) {
  const { recording, apply } = useSpeakerActions();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (row.match !== 'matched') return null;
  const theirs = row.unmatch === 'them';
  const label = theirs ? (row.unmatchLabel ?? 'Not me') : 'Not me';
  const firstName = (row.name ?? '').split(' ')[0];

  const unname = async () => {
    setBusy(true);
    setError(null);
    try {
      apply(
        theirs
          ? await unmatchSpeaker(recording.id, row.id)
          : await setIsMe(recording.id, row.id, false),
      );
      onClose();
      onUndone();
    } catch (failure) {
      setError(isMeErrorText(failure));
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        role="menuitem"
        aria-label={label}
        aria-describedby={`not-me-${row.id}`}
        data-testid={testIds.notMeMenuItem}
        className="grid grid-cols-[auto_1fr] items-start gap-x-2 rounded bg-ground px-2 py-1.5 text-left text-ink disabled:opacity-50"
        disabled={busy}
        onClick={() => void unname()}
      >
        <XMarkIcon />
        <span>{label}</span>
        <small
          id={`not-me-${row.id}`}
          className="col-start-2 block max-w-56 text-meta text-ink-muted"
        >
          {theirs
            ? `Unnames this speaker. ${firstName} won’t be matched again in this recording.`
            : 'Unnames this speaker. It won’t be matched to you again in this recording.'}
        </small>
      </button>
      {error && (
        <p role="alert" className="max-w-56 px-2 py-1 text-meta text-danger">
          {error}
        </p>
      )}
    </>
  );
}
