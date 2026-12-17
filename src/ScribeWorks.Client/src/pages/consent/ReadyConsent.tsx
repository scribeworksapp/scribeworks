import { useState } from 'react';
import type { ConsentView } from '../../api/consentTypes';
import { SignedInAs } from './SignedInAs';

// W8 (P11 on a narrow screen): who is asking, what it gets, Deny and Allow, who you are.
// The wording names only what exists today (D25).
export function ReadyConsent({
  view,
  busy,
  onAllow,
  onDeny,
  onSwitch,
}: {
  view: ConsentView;
  busy: boolean;
  onAllow: (rename: boolean) => void;
  onDeny: () => void;
  onSwitch: () => void;
}) {
  const [rename, setRename] = useState(true);
  return (
    <>
      <h1 className="text-[22px] font-bold leading-tight text-ink">
        {view.clientName} wants to use your ScribeWorks
      </h1>
      <p className="text-[14px] text-ink-muted">
        {view.clientName} · <span className="font-mono">{view.clientSite}</span> · after you choose,
        you go back to {view.returnsTo}
      </p>
      <ul className="grid divide-y divide-edge border-y border-edge text-left">
        <li className="flex gap-3 py-3">
          <input
            type="checkbox"
            checked
            disabled
            readOnly
            id="consent-read"
            className="mt-1 h-4 w-4 accent-signal"
          />
          <label htmlFor="consent-read" className="grid gap-0.5">
            <span className="font-semibold text-ink">
              Read your recordings, transcripts and summaries
            </span>
            <span className="text-[14px] text-ink-muted">
              Titles, dates and lengths, transcript text with timestamps, and summaries.
            </span>
          </label>
        </li>
        {view.renameRequested && (
          <li className="flex gap-3 py-3">
            <input
              type="checkbox"
              id="consent-rename"
              checked={rename}
              disabled={busy}
              onChange={(event) => setRename(event.target.checked)}
              className="mt-1 h-4 w-4 accent-signal"
            />
            <label htmlFor="consent-rename" className="grid gap-0.5">
              <span className="font-semibold text-ink">
                Rename recordings and speakers, and edit your vocabulary
              </span>
              <span className="text-[14px] text-ink-muted">
                Untick this to keep {view.clientName} read-only.
              </span>
            </label>
          </li>
        )}
      </ul>
      <p className="text-left text-[14px] text-ink-muted">
        It can&apos;t delete anything, download audio, or see anyone else&apos;s recordings.
      </p>
      <div className="grid grid-cols-2 gap-3">
        <button type="button" className="btn-ghost h-11" disabled={busy} onClick={onDeny}>
          Deny
        </button>
        <button
          type="button"
          className="btn-signal h-11"
          disabled={busy}
          onClick={() => onAllow(view.renameRequested && rename)}
        >
          Allow
        </button>
      </div>
      {view.signedInAs && (
        <SignedInAs person={view.signedInAs} switching={busy} onSwitch={onSwitch} />
      )}
      <p className="text-center text-[13px] text-ink-muted">
        You can revoke this any time in Settings › Agents.
      </p>
    </>
  );
}
