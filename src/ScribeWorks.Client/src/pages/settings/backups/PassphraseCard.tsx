import { useState } from 'react';
import { Field } from './Field';
import type { Draft, DraftChange, FieldError } from './settingsDraft';

type Props = {
  draft: Draft;
  onChange: DraftChange;
  error: FieldError | null;
  // The number of the saved passphrase, 0 before the first.
  generation: number;
  // first: a passphrase must be typed. saved: nothing to type. change: a new one is being typed.
  mode: 'first' | 'saved' | 'change';
  onStartChange: () => void;
  onKeepCurrent: () => void;
};

const WARNING = 'rounded-panel bg-wait-soft px-3 py-2.5 text-wait';

// The passphrase, typed twice. Only the browser compares the two.
export function PassphraseCard(props: Props) {
  const { draft, onChange, error, generation, mode, onStartChange, onKeepCurrent } = props;
  // "Not the same" waits until the second box is left, or holds as much as the first.
  const [left, setLeft] = useState(false);
  const differ =
    draft.passphraseAgain !== '' &&
    draft.passphrase !== draft.passphraseAgain &&
    (left || draft.passphraseAgain.length >= draft.passphrase.length);

  return (
    <section
      aria-labelledby="backups-passphrase-title"
      className="panel grid min-w-0 gap-3 p-4 text-meta"
    >
      <h3 id="backups-passphrase-title" className="text-base font-bold text-ink">
        Passphrase
      </h3>
      {mode === 'saved' ? (
        <>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-ink">Passphrase {generation} is in use.</p>
            <button
              type="button"
              className="btn-ghost"
              data-change-passphrase
              onClick={onStartChange}
            >
              Change passphrase
            </button>
          </div>
          <p className="text-ink-muted">
            Keep every passphrase you have used. Nobody can open a backup without it.
          </p>
        </>
      ) : (
        <>
          {mode === 'change' && (
            <p className="text-ink">
              Passphrase {generation} is in use. The new one becomes passphrase {generation + 1}.
            </p>
          )}
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3 @min-[640px]:grid-cols-2">
            <Field
              label={mode === 'change' ? 'New passphrase' : 'Passphrase'}
              name="passphrase"
              type="password"
              autoComplete="new-password"
              placeholder={mode === 'first' ? 'At least 12 characters' : undefined}
              error={error?.field === 'passphrase' ? error.message : undefined}
              value={draft.passphrase}
              onChange={(e) => onChange({ passphrase: e.target.value })}
            />
            <Field
              label="Type it again"
              name="passphraseAgain"
              type="password"
              autoComplete="new-password"
              error={differ ? 'The two passphrases are not the same.' : undefined}
              value={draft.passphraseAgain}
              onFocus={() => draft.passphraseAgain === '' && setLeft(false)}
              onBlur={() => setLeft(true)}
              onChange={(e) => onChange({ passphraseAgain: e.target.value })}
            />
          </div>
          <p className={WARNING}>
            {mode === 'change'
              ? `Keep passphrase ${generation} as well. Audio that is already backed up stays under it, and only new audio uses passphrase ${generation + 1}.`
              : 'Write the passphrase down and keep it away from this server. If it is lost, nobody can open the backups, not even you.'}
          </p>
          {mode === 'change' && (
            <div>
              <button type="button" className="btn-ghost" onClick={onKeepCurrent}>
                Keep the current one
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
