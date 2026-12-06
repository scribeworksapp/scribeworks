import { useEffect, useState } from 'react';
import { getSignInSettings } from '../../api/signInSettings';
import type { SignInSettings } from '../../api/signInSettingsTypes';
import { CheckHeadersPanel } from './signIn/CheckHeadersPanel';
import { ModesPanel } from './signIn/ModesPanel';
import { PassThroughPanel } from './signIn/PassThroughPanel';
import { ProxySettingsPanel } from './signIn/ProxySettingsPanel';

// Settings > Sign-in (W15, W16, C8). Admins only: the page lists it under "This server". Everything shown is made by
// the server; nothing here is editable (the settings live in the environment).
export function SignInSection() {
  const [settings, setSettings] = useState<SignInSettings | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let live = true;
    getSignInSettings().then(
      (view) => {
        if (live) setSettings(view);
      },
      () => {
        if (live) setError(true);
      },
    );
    return () => {
      live = false;
    };
  }, []);

  if (error)
    return (
      <p role="alert" className="text-meta text-danger">
        Couldn't load the sign-in settings. Try again.
      </p>
    );
  if (settings === null) return <p className="text-meta text-ink-muted">Loading sign-in…</p>;

  const proxy = settings.proxy !== null;
  return (
    <div className="grid items-start gap-4 lg:grid-cols-2">
      <div className="grid gap-4">
        <ModesPanel settings={settings} />
        <ProxySettingsPanel settings={settings} />
      </div>
      <div className="grid gap-4">
        {proxy && <CheckHeadersPanel />}
        <PassThroughPanel paths={settings.passThrough} />
      </div>
    </div>
  );
}
