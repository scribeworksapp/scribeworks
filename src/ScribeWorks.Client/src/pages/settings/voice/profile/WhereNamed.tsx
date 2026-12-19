import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { SharedVoiceView, VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { SharedConsentDialog } from '../SharedConsentDialog';
import { GoBackDialog } from './GoBackDialog';

export type WhereNamedProps = {
  page: VoiceProfilePage;
  // The page the server answers with after the person changes their choice.
  onPage: (page: VoiceProfilePage) => void;
};

type Choice = 'own' | 'everyone';

// Paused keeps Everyone's recordings picked; a signature that no longer stands shows My recordings only.
const pickedOf = (state: SharedVoiceView['state']): Choice =>
  state === 'everyone' || state === 'paused' ? 'everyone' : 'own';

function Option({
  value,
  picked,
  title,
  line,
  onPick,
}: {
  value: Choice;
  picked: boolean;
  title: string;
  line: string;
  onPick: () => void;
}) {
  return (
    <label
      className={`flex cursor-pointer items-start gap-3 rounded-xl border px-3.5 py-3 focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-ink ${
        picked ? 'border-ink bg-ground' : 'border-edge-strong bg-panel'
      }`}
    >
      <input
        type="radio"
        name="where-named"
        value={value}
        className="mt-1 accent-ink"
        checked={picked}
        onChange={onPick}
      />
      <span className="grid gap-0.5">
        <b className="text-ink">{title}</b>
        {line && <span className="text-meta text-ink-muted">{line}</span>}
      </span>
    </label>
  );
}

function Named({ named }: { named: NonNullable<SharedVoiceView['named']> }) {
  const last = named.recordings.length - 1;
  return (
    <div data-testid="shared-named" className="grid gap-1 rounded-xl bg-ground px-3.5 py-3">
      <b className="text-ink">{named.label}</b>
      <p className="text-meta text-ink-muted">{named.detailLabel}</p>
      {named.recordings.length > 0 && (
        <p className="text-meta text-ink-dim">
          {named.recordings.map((recording, index) => (
            <span key={recording.id}>
              {index > 0 && (index === last ? ' and ' : ', ')}
              <Link to={`/recordings/${recording.id}`} className="font-semibold text-signal-text">
                {recording.title}
              </Link>
            </span>
          ))}
          .
        </p>
      )}
    </div>
  );
}

// W4, W7, W8b: where the person is named, and where they have been. Every line is the server's; the choice moves only
// when the server answers with a new page.
export function WhereNamed({ page, onPage }: WhereNamedProps) {
  const [dialog, setDialog] = useState<'sign' | 'back' | null>(null);
  const shared = page.shared;
  if (!shared) return null;
  const picked = pickedOf(shared.state);
  const close = () => setDialog(null);
  const done = (next: VoiceProfilePage) => {
    setDialog(null);
    onPage(next);
  };

  return (
    <>
      {shared.noticeLabel && (
        <p
          data-testid="shared-notice"
          className="rounded-xl bg-wait-soft px-3.5 py-3 text-meta text-wait"
        >
          {shared.noticeLabel}
        </p>
      )}
      <fieldset data-testid="where-named" className="grid gap-2">
        <legend className="mb-2 font-bold text-ink">Where you're named</legend>
        <Option
          value="own"
          picked={picked === 'own'}
          title="My recordings only"
          line={shared.ownLabel}
          onPick={() => setDialog('back')}
        />
        <Option
          value="everyone"
          picked={picked === 'everyone'}
          title="Everyone's recordings on this server"
          line={shared.everyoneLabel}
          onPick={() => setDialog('sign')}
        />
      </fieldset>
      {shared.named && <Named named={shared.named} />}
      {dialog === 'sign' && <SharedConsentDialog shared={shared} onSigned={done} onClose={close} />}
      {dialog === 'back' && <GoBackDialog named={shared.named} onDone={done} onClose={close} />}
    </>
  );
}
