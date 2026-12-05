import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { createDeviceSessionCode } from '../api/deviceSessions';
import { useMe } from '../SignInGate';
import { DEVICE_SIGN_IN_TEST_IDS as IDS } from './deviceSignIn/testIds';

type Step =
  | { kind: 'confirm' }
  | { kind: 'minting' }
  | { kind: 'minted'; openAppUrl: string }
  | { kind: 'failed'; message: string };

// /device-sign-in?challenge=&state=&device= (C4): the phone app opens it in the system browser. Confirm mints a
// one-use code, then sends the person back to the app with it; the Open ScribeWorks link is there in case the
// browser doesn't follow the redirect. Pending people may use it, so the app can show them the pending answer itself.
export function DeviceSignInPage() {
  const [params] = useSearchParams();
  const me = useMe();
  const [step, setStep] = useState<Step>({ kind: 'confirm' });
  const challenge = params.get('challenge') ?? '';
  const state = params.get('state') ?? '';
  const deviceName = (params.get('device') ?? '').trim();

  if (challenge === '' || state === '' || deviceName === '') {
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
      setStep({ kind: 'minted', openAppUrl });
      window.location.assign(openAppUrl);
    } catch (error) {
      const message = error instanceof ApiError ? error.message : "Couldn't reach the server.";
      setStep({ kind: 'failed', message });
    }
  };

  const minting = step.kind === 'minting';
  return (
    <main data-testid={IDS.page} className="mx-auto grid max-w-sm gap-4 px-4 py-16">
      <h1 className="page-title">Sign in {deviceName} to ScribeWorks?</h1>
      {me?.email != null && <p className="text-meta text-ink">You're signing in as {me.email}.</p>}
      <p className="panel px-3 py-2 text-meta text-ink">
        Only continue if you just tapped Sign in in the ScribeWorks app.
      </p>
      {step.kind === 'minted' ? (
        <a href={step.openAppUrl} data-testid={IDS.openApp} className="btn-signal no-underline">
          Open ScribeWorks
        </a>
      ) : (
        <button
          type="button"
          className="btn-signal"
          data-testid={IDS.confirm}
          disabled={minting}
          aria-busy={minting}
          onClick={() => void confirm()}
        >
          Confirm
        </button>
      )}
      {step.kind === 'failed' && (
        <p role="alert" data-testid={IDS.error} className="text-meta text-danger">
          {step.message}
        </p>
      )}
    </main>
  );
}
