import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { ApiError, api } from '../../api/client';
import { consentApi } from '../../api/consent';
import type { ConsentView } from '../../api/consentTypes';
import { GoogleGlyph } from '../../components/icons';
import { ConsentFrame } from './ConsentFrame';
import { ConsentNotice } from './ConsentNotice';
import { ReadyConsent } from './ReadyConsent';

const GONE_MESSAGE =
  'This request has expired or was already answered. Go back to your agent and connect again.';

const GONE: ConsentView = {
  state: 'gone',
  clientName: null,
  clientSite: null,
  returnsTo: null,
  renameRequested: false,
  signInUrl: null,
  signedInAs: null,
  deniedUrl: null,
};

type Load = { kind: 'loading' } | { kind: 'failed' } | { kind: 'loaded'; view: ConsentView };

// /oauth/consent?request=<id> (C2): one GET decides the screen. It answers a signed-out visitor
// itself (S9), so it sits outside the sign-in gate. Allow and Deny POST, then the browser goes to
// the agent's redirect.
export function ConsentPage() {
  const [params] = useSearchParams();
  const requestId = params.get('request') ?? '';
  const [load, setLoad] = useState<Load>({ kind: 'loading' });
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  // Bumped by Switch account, so the GET runs again for the now signed-out browser.
  const [reads, setReads] = useState(0);

  useEffect(() => {
    if (requestId === '') return;
    let active = true;
    consentApi.get(requestId).then(
      (view) => active && setLoad({ kind: 'loaded', view }),
      (error: unknown) =>
        active &&
        setLoad(
          error instanceof ApiError && error.status === 404
            ? { kind: 'loaded', view: GONE }
            : { kind: 'failed' },
        ),
    );
    return () => {
      active = false;
    };
  }, [requestId, reads]);

  const decide = async (allow: boolean, rename: boolean) => {
    setBusy(true);
    setProblem(null);
    try {
      const { redirectUrl } = await consentApi.decide(
        requestId,
        allow ? { allow, rename } : { allow },
      );
      window.location.assign(redirectUrl);
    } catch (error) {
      setBusy(false);
      if (error instanceof ApiError && error.status === 404) {
        setLoad({ kind: 'loaded', view: GONE });
      } else if (error instanceof ApiError && error.status === 409) {
        setLoad((current) =>
          current.kind === 'loaded'
            ? { kind: 'loaded', view: { ...current.view, state: 'agentsOff' } }
            : current,
        );
      } else {
        setProblem("Couldn't reach the server. Try again.");
      }
    }
  };

  const switchAccount = async () => {
    setBusy(true);
    setProblem(null);
    try {
      await api.post('/api/auth/sign-out');
      setReads((count) => count + 1);
    } catch {
      setProblem("Couldn't sign you out. Try again.");
    }
    setBusy(false);
  };

  const view = requestId === '' ? GONE : load.kind === 'loaded' ? load.view : null;
  const name = view?.clientName ?? '';

  return (
    <ConsentFrame>
      {requestId !== '' && load.kind === 'loading' && (
        <p role="status" className="text-[14px] text-ink-muted">
          Loading…
        </p>
      )}
      {requestId !== '' && load.kind === 'failed' && (
        <ConsentNotice tone="danger" title="We couldn't reach the server. Reload to try again." />
      )}
      {view?.state === 'gone' && <ConsentNotice tone="danger" title={GONE_MESSAGE} />}
      {view?.state === 'signIn' && (
        <>
          <h1 className="text-[22px] font-bold leading-tight text-ink">
            Sign in to connect {name}
          </h1>
          <p className="text-[15px] text-ink-muted">
            {name} ({view.clientSite}) asked to use your ScribeWorks. Sign in first, then you choose
            what it can do.
          </p>
          {view.signInUrl && (
            <a
              className="btn-signal h-11 w-full gap-2.5 rounded-xl py-0 text-[15px] font-semibold no-underline"
              href={view.signInUrl}
            >
              <GoogleGlyph size={22} />
              Continue with Google
            </a>
          )}
          <p className="text-[13px] text-ink-muted">
            New accounts wait until an admin approves them, and can&apos;t connect an agent until
            then.
          </p>
        </>
      )}
      {view?.state === 'waiting' && (
        <>
          <ConsentNotice tone="wait" title="An admin hasn't approved this account yet">
            You can connect {name} once you&apos;re approved. An admin approves people in Settings ›
            People.
          </ConsentNotice>
          {view.deniedUrl && (
            <a className="btn-ghost h-11 no-underline" href={view.deniedUrl}>
              Back to {name}
            </a>
          )}
        </>
      )}
      {view?.state === 'agentsOff' && (
        <>
          <ConsentNotice tone="danger" title="Agent access is off on this server">
            An admin turned it off, so {name} can&apos;t connect.
          </ConsentNotice>
          {view.deniedUrl && (
            <a className="btn-ghost h-11 no-underline" href={view.deniedUrl}>
              Back to {name}
            </a>
          )}
        </>
      )}
      {view?.state === 'ready' && (
        <ReadyConsent
          view={view}
          busy={busy}
          onAllow={(rename) => void decide(true, rename)}
          onDeny={() => void decide(false, false)}
          onSwitch={() => void switchAccount()}
        />
      )}
      {problem && <ConsentNotice tone="danger" title={problem} />}
    </ConsentFrame>
  );
}
