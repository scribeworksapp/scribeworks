import type { SignInSettings } from '../../../api/signInSettingsTypes';

// How people sign in (W15): the three modes, the one in use marked. Labels come from the server.
export function ModesPanel({ settings }: { settings: SignInSettings }) {
  return (
    <section aria-labelledby="signin-modes-title" className="panel grid gap-3 p-6">
      <h2 id="signin-modes-title" className="text-lg font-bold text-ink">
        How people sign in
      </h2>
      <p className="text-meta text-ink-muted">
        Set in the server's environment. Restart the server to change it. One mode at a time.
      </p>
      <ul className="grid gap-2">
        {settings.modes.map((m) => (
          <li
            key={m.id}
            data-testid={`signin-mode-${m.id}`}
            data-in-use={m.inUse}
            className={`grid grid-cols-[150px_1fr_auto] items-center gap-3 rounded-panel border px-4 py-3 text-meta ${
              m.inUse ? 'border-ink' : 'border-edge'
            }`}
          >
            <span className="font-bold text-ink">{m.label}</span>
            <span className="text-ink-muted">{m.detail}</span>
            {m.inUse && (
              <span className="rounded-full bg-ok-soft px-2.5 py-0.5 text-xs font-bold text-ok">
                In use
              </span>
            )}
          </li>
        ))}
      </ul>
      {settings.google && (
        <dl className="grid gap-1 text-meta">
          <div className="flex gap-3">
            <dt className="w-36 text-ink-muted">Client id</dt>
            <dd data-testid="signin-google-client" className="font-mono text-ink">
              {settings.google.clientId}
            </dd>
          </div>
          <div className="flex gap-3">
            <dt className="w-36 text-ink-muted">Sign-up</dt>
            <dd data-testid="signin-google-signup" className="text-ink">
              {settings.google.signupMode === 'invite_only' ? 'Invite only' : 'Approval'}
              {settings.google.allowedDomains.length > 0 &&
                ` · ${settings.google.allowedDomains.join(', ')}`}
            </dd>
          </div>
        </dl>
      )}
    </section>
  );
}
