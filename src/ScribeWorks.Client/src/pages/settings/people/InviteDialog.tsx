import { useState } from 'react';
import { createInvites } from '../../../api/adminInvites';
import type { InvitesCreated } from '../../../api/adminInvitesTypes';
import type { PersonRole } from '../../../api/peopleTypes';
import { CopyButton } from './invite/CopyButton';
import { EmailChips } from './invite/EmailChips';
import { InviteLinks } from './invite/InviteLinks';
import { copyAllText } from './invite/inviteLines';
import { addEmails, splitEmails } from './invite/parseEmails';
import { useDialogFocus } from './invite/useDialogFocus';

// W9: emails and a role in, one link per person out. The links are shown once, so they are kept
// only while the dialog is open.
const MAX_EMAILS = 50;

// New copy (not in the mock-up): the server's codes in plain words.
const NO_EMAILS = 'Add at least one email address.';
const TOO_MANY = `Invite up to ${MAX_EMAILS} people at a time.`;
const failureText = (e: unknown) =>
  e instanceof Error && e.message === 'no_emails'
    ? NO_EMAILS
    : e instanceof Error && e.message === 'too_many_emails'
      ? TOO_MANY
      : 'Could not create the links. Try again.';

// The form is mounted only while open, so closing drops the one-time links and any reply still
// in flight; a reopened dialog is a fresh, empty one.
export function InviteDialog(props: { open: boolean; onClose: () => void; onCreated: () => void }) {
  return props.open ? <InviteForm onClose={props.onClose} onCreated={props.onCreated} /> : null;
}

function InviteForm({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { dialog, onKeyDown } = useDialogFocus(true, onClose);
  const [emails, setEmails] = useState<string[]>([]);
  const [draft, setDraft] = useState('');
  const [role, setRole] = useState<PersonRole>('member');
  const [created, setCreated] = useState<InvitesCreated | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const create = async () => {
    const all = addEmails(emails, splitEmails(draft));
    setEmails(all);
    setDraft('');
    if (all.length === 0 || all.length > MAX_EMAILS) {
      setError(all.length === 0 ? NO_EMAILS : TOO_MANY);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      setCreated(await createInvites({ emails: all, role }));
    } catch (e) {
      setError(failureText(e));
    } finally {
      setBusy(false);
    }
  };

  const done = () => {
    if (created && created.links.length > 0) onCreated();
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 grid grid-cols-[minmax(0,1fr)] place-items-center bg-ink/40 p-4">
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby="invite-title"
        tabIndex={-1}
        onKeyDown={onKeyDown}
        className="grid max-h-full w-full min-w-0 max-w-xl grid-cols-[minmax(0,1fr)] gap-4 overflow-y-auto rounded-2xl border border-edge bg-panel p-6 shadow-xl outline-none"
      >
        <div className="flex items-start justify-between">
          <h2 id="invite-title" className="text-xl font-semibold text-ink">
            Invite people
          </h2>
          <button
            type="button"
            aria-label="Close"
            onClick={onClose}
            className="rounded px-2 text-xl text-ink-muted hover:text-ink"
          >
            ×
          </button>
        </div>
        <div className="grid gap-2">
          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Emails</h3>
          <EmailChips
            emails={emails}
            onChange={setEmails}
            draft={draft}
            onDraft={setDraft}
            disabled={created !== null}
          />
        </div>
        <label className="flex items-center gap-3 text-ink-muted">
          Role
          <select
            value={role}
            disabled={created !== null}
            onChange={(event) => setRole(event.target.value as PersonRole)}
            className="rounded-lg border border-edge-strong bg-panel px-3 py-1.5 text-ink"
          >
            <option value="member">Member</option>
            <option value="admin">Admin</option>
          </select>
        </label>
        {error && (
          <p role="alert" className="text-meta text-danger">
            {error}
          </p>
        )}
        {created && <InviteLinks created={created} />}
        <div className="flex justify-end gap-2 border-t border-edge pt-4">
          {created ? (
            <>
              {created.links.length > 0 && (
                <CopyButton text={copyAllText(created.links)} label="Copy all" name="Copy all" />
              )}
              <button
                type="button"
                onClick={done}
                className="rounded-lg bg-signal px-4 py-1.5 text-sm font-semibold text-signal-ink"
              >
                Done
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={create}
              className="rounded-lg bg-signal px-4 py-1.5 text-sm font-semibold text-signal-ink disabled:opacity-60"
            >
              Create links
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
