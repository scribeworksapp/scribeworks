import { useState, type ClipboardEvent, type KeyboardEvent } from 'react';
import { addEmails, splitEmails } from './parseEmails';

type Props = {
  emails: string[];
  onChange: (emails: string[]) => void;
  disabled: boolean;
  // Lets the dialog take the half-typed address when Create links is pressed.
  draft: string;
  onDraft: (text: string) => void;
};

// Addresses as chips. Enter, comma, space or leaving the box commits what is typed; pasting
// several lines commits them all.
export function EmailChips({ emails, onChange, disabled, draft, onDraft }: Props) {
  const [focused, setFocused] = useState(false);
  const commit = (text: string) => {
    const incoming = splitEmails(text);
    if (incoming.length > 0) onChange(addEmails(emails, incoming));
    onDraft('');
  };
  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',' || event.key === ';') {
      event.preventDefault();
      commit(draft);
    } else if (event.key === 'Backspace' && draft === '' && emails.length > 0) {
      onChange(emails.slice(0, -1));
    }
  };
  const onPaste = (event: ClipboardEvent<HTMLInputElement>) => {
    const text = event.clipboardData.getData('text');
    if (/[\s,;]/.test(text.trim())) {
      event.preventDefault();
      commit(draft + text);
    }
  };
  return (
    <div
      className={`flex flex-wrap items-center gap-2 rounded-xl border bg-panel p-3 ${focused ? 'border-signal' : 'border-edge-strong'}`}
    >
      {emails.map((email) => (
        <span
          key={email}
          className="inline-flex items-center gap-1 rounded-full border border-edge bg-ground py-1 pl-3 pr-2 text-sm text-ink"
        >
          {email}
          {!disabled && (
            <button
              type="button"
              aria-label={`Remove ${email}`}
              onClick={() => onChange(emails.filter((e) => e !== email))}
              className="rounded-full px-1 text-ink-muted hover:text-ink"
            >
              ×
            </button>
          )}
        </span>
      ))}
      {!disabled && (
        <input
          data-autofocus
          aria-label="Add another email"
          placeholder={emails.length === 0 ? 'Email address' : 'Add another'}
          value={draft}
          onChange={(event) => onDraft(event.target.value)}
          onKeyDown={onKeyDown}
          onPaste={onPaste}
          onFocus={() => setFocused(true)}
          onBlur={() => {
            setFocused(false);
            commit(draft);
          }}
          className="min-w-40 flex-1 bg-transparent text-ink outline-none placeholder:text-ink-muted"
        />
      )}
    </div>
  );
}
