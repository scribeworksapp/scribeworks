import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { createDeviceSessionCode } from '../api/deviceSessions';
import { useAuthOptions } from '../AuthOptionsContext';
import { useMe, useSignOut } from '../SignInGate';
import lockupDark from '../assets/lockup-dark.svg';
import lockupLight from '../assets/lockup-light.svg';
import { DEVICE_SIGN_IN_TEST_IDS as IDS } from './deviceSignIn/testIds';

type Step =
  | { kind: 'confirm' }
  | { kind: 'minting' }
  | { kind: 'minted'; openAppUrl: string; stayed: boolean }
  | { kind: 'failed'; message: string };

// How long the page may stay visible after Continue before it offers the Open the app button.
const OPEN_APP_DELAY_MS = 2000;

// The server's own check on state (DeviceSignIn): it is echoed into the scribeworks:// URL, so it must match.
const STATE_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

// /device-sign-in?challenge=&state=&device= (C4): the phone app opens it in the system browser. Continue mints a
// one-use code, then sends the person back to the app with it; the Open the app button shows if the page is still
// visible 2 s later (the browser didn't follow the redirect). Pending people may use it, so the app can show them the pending answer itself.
export function DeviceSignInPage() {
  const [params] = useSearchParams();
  const me = useMe();
  const options = useAuthOptions();
  const proxyName = options?.mode === 'proxy' ? options.proxy?.name : null;
  const signOut = useSignOut();
  const [signOutFailed, setSignOutFailed] = useState(false);
  const [step, setStep] = useState<Step>({ kind: 'confirm' });
  const minted = step.kind === 'minted';
  useEffect(() => {
    if (!minted) return;
    const timer = setTimeout(() => {
      // Still visible means the browser didn't hand back to the app.
      if (document.visibilityState !== 'visible') return;
      setStep((current) => (current.kind === 'minted' ? { ...current, stayed: true } : current));
    }, OPEN_APP_DELAY_MS);
    return () => clearTimeout(timer);
  }, [minted]);
  const challenge = params.get('challenge') ?? '';
  const state = params.get('state') ?? '';
  const deviceName = (params.get('device') ?? '').trim();

  if (challenge === '' || !STATE_PATTERN.test(state) || deviceName === '') {
    return (
      <main data-testid={IDS.page} className="mx-auto grid max-w-sm gap-4 px-4 py-16">
        <h1 className="page-title">Sign in to ScribeWorks</h1>
        <p role="alert" data-testid={IDS.incomplete} className="text-meta text-ink">
          This link is incomplete. Start again from the ScribeWorks app.
        </p>
      </main>
    );
  }

  const confirm = async () => {
    setStep({ kind: 'minting' });
    try {
      const { openAppUrl } = await createDeviceSessionCode({ challenge, state, deviceName });
      setStep({ kind: 'minted', openAppUrl, stayed: false });
      window.location.assign(openAppUrl);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Couldn't reach the server.";
      setStep({ kind: 'failed', message });
    }
  };

  const minting = step.kind === 'minting';
  const firstName = me?.name?.trim().split(/\s+/)[0] ?? '';
  const cancelUrl = `scribeworks://signed-in?error=cancelled&state=${encodeURIComponent(state)}&iss=${encodeURIComponent(window.location.origin)}`;
  return (
    <main data-testid={IDS.page} className="mx-auto grid max-w-sm gap-4 px-4 py-10">
      <picture>
        <source media="(prefers-color-scheme: dark)" srcSet={lockupDark} />
        <img src={lockupLight} alt="ScribeWorks" className="h-[30px] w-auto" />
      </picture>
      <h1 className="page-title">Sign in to ScribeWorks on {deviceName}?</h1>
      {me?.email != null && (
        <p data-testid={IDS.account} className="text-meta text-ink">
          You're signing in as {me.name != null && <b>{me.name} </b>}({me.email}).
        </p>
      )}
      <p className="panel flex gap-2 px-3 py-2 text-meta text-ink">
        <span aria-hidden="true">⚠</span>
        <span>
          Only continue if you just tapped <b>Sign in</b> in the ScribeWorks app on this phone.
        </span>
      </p>
      {step.kind === 'minted' ? (
        step.stayed && (
          <a href={step.openAppUrl} data-testid={IDS.openApp} className="btn-signal no-underline">
            Open the app
          </a>
        )
      ) : (
        <>
          <button
            type="button"
            className="btn-signal"
            data-testid={IDS.confirm}
            disabled={minting}
            aria-busy={minting}
            onClick={() => void confirm()}
          >
            Continue
          </button>
          <a href={cancelUrl} data-testid={IDS.cancel} className="btn-ghost no-underline">
            Cancel
          </a>
        </>
      )}
      {step.kind === 'failed' && (
        <p role="alert" data-testid={IDS.error} className="text-meta text-danger">
          {step.message}
        </p>
      )}
      <p className="text-meta text-ink-muted">
        This phone gets its own key for this server.{' '}
        {proxyName
          ? `You're signing in through ${proxyName}; the phone never sees your sign-in. `
          : "It isn't your Google password. "}
        You can sign the phone out on the web, in Settings › Phones.
      </p>
      {firstName !== '' && (
        <p className="text-meta text-ink-muted">
          Not {firstName}?{' '}
          <button
            type="button"
            data-testid={IDS.useAnother}
            className="font-medium text-signal underline"
            onClick={() => {
              setSignOutFailed(false);
              signOut().catch(() => setSignOutFailed(true));
            }}
          >
            Use another account
          </button>
        </p>
      )}
      {signOutFailed && (
        <p role="alert" data-testid={IDS.signOutError} className="text-meta text-danger">
          Couldn't sign you out. Try again.
        </p>
      )}
    </main>
  );
}
