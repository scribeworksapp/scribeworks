import { useEffect, useRef, useState } from 'react';
import { ApiError } from '../../../api/client';
import { getSignUp, setSignUp } from '../../../api/signUp';
import type { SignUpMode, SignUpSettings } from '../../../api/signUpTypes';

const mono = 'font-mono text-[12.5px] font-semibold text-ink';

const CHOICES: { id: SignUpMode; label: string; detail: string }[] = [
  {
    id: 'approval',
    label: 'People you approve',
    detail: 'Anyone can sign in with Google, then waits until you approve them.',
  },
  {
    id: 'invite_only',
    label: 'Only people you invite',
    detail:
      'Send invites from this page. Only people with an invite link, or an address at an allowed domain, can join.',
  },
];

const MODE_VARIABLE = 'SCRIBEWORKS_SIGNUP_ENABLED';
const DOMAINS_VARIABLE = 'SCRIBEWORKS_ALLOWED_DOMAINS';

function Locked({ variable }: { variable: string }) {
  return (
    <p className="text-meta text-ink-muted">
      Set by the server&rsquo;s environment (<code className={mono}>{variable}</code>)
    </p>
  );
}

function errorText(e: unknown): string {
  if (e instanceof ApiError) {
    if (e.message === 'locked_by_environment')
      return 'The server’s environment sets this, so it can’t be changed here.';
    if (e.message === 'invalid_domain') return 'That is not a domain. Use a name like example.com.';
    if (e.message === 'invalid_mode') return 'That sign-up choice is not one the server knows.';
  }
  return e instanceof Error ? e.message : 'That did not work';
}

// Who can join, for admins (D12, D23): the two choices and the allowed domains. Every change is saved at once; the
// server's answer replaces what is shown, and a refusal is said here and leaves the last saved values in place.
export function SignupControl() {
  const [view, setView] = useState<SignUpSettings | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState('');
  const [saving, setSaving] = useState(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    getSignUp().then(
      (v) => {
        if (mounted.current) setView(v);
      },
      (e: unknown) => {
        if (mounted.current) setError(errorText(e));
      },
    );
    return () => {
      mounted.current = false;
    };
  }, []);

  if (!view) {
    return error ? (
      <p role="alert" className="text-meta text-danger">
        {error}
      </p>
    ) : null;
  }

  async function save(mode: SignUpMode, allowedDomains: string[]): Promise<boolean> {
    setError(null);
    setSaving(true);
    try {
      const saved = await setSignUp({ mode, allowedDomains });
      if (mounted.current) setView(saved);
      return true;
    } catch (e) {
      if (mounted.current) setError(errorText(e));
      return false;
    } finally {
      if (mounted.current) setSaving(false);
    }
  }

  async function add() {
    const domain = draft.trim().toLowerCase();
    if (!domain || !view) return;
    if (view.allowedDomains.includes(domain)) {
      setDraft('');
      return;
    }
    if (await save(view.mode, [...view.allowedDomains, domain])) setDraft('');
  }

  return (
    <div className="grid gap-3">
      <fieldset className="grid gap-2" disabled={saving || view.modeLocked}>
        <legend className="text-meta font-bold text-ink">Who can join</legend>
        {CHOICES.map(({ id, label, detail }) => (
          <label key={id} className="flex items-start gap-2.5">
            <input
              type="radio"
              name="signup-mode"
              className="mt-1"
              checked={view.mode === id}
              onChange={() => void save(id, view.allowedDomains)}
            />
            <span>
              <span className="block font-semibold text-ink">{label}</span>
              <span className="block text-meta text-ink-muted">{detail}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {view.modeLocked && <Locked variable={MODE_VARIABLE} />}
      <div className="grid gap-2">
        <h3 className="text-meta font-bold text-ink">Allowed domains</h3>
        <p className="text-meta text-ink-muted">
          People at these domains join straight away, without an invite or approval.
        </p>
        {view.allowedDomains.length === 0 && (
          <p className="text-meta text-ink-muted">No domains yet.</p>
        )}
        <ul className="grid gap-1">
          {view.allowedDomains.map((domain) => (
            <li key={domain} className="flex items-center gap-2">
              <code className={mono}>{domain}</code>
              {!view.domainsLocked && (
                <button
                  type="button"
                  className="btn-ghost"
                  disabled={saving}
                  aria-label={`Remove ${domain}`}
                  onClick={() =>
                    void save(
                      view.mode,
                      view.allowedDomains.filter((d) => d !== domain),
                    )
                  }
                >
                  &times;
                </button>
              )}
            </li>
          ))}
        </ul>
        {view.domainsLocked ? (
          <Locked variable={DOMAINS_VARIABLE} />
        ) : (
          <form
            className="flex items-center gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void add();
            }}
          >
            <label>
              <span className="sr-only">Add a domain</span>
              <input
                className="field w-64"
                placeholder="example.com"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
              />
            </label>
            <button type="submit" className="btn-ghost" disabled={saving || draft.trim() === ''}>
              + Add a domain
            </button>
          </form>
        )}
      </div>
      <p className="text-meta text-ink-muted">Invited people skip the wait.</p>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
    </div>
  );
}
