import { useEffect, useState } from 'react';
import { Link, NavLink, useLocation, useNavigate, useParams } from 'react-router-dom';
import { ApiError } from '../api/client';
import { webhooksApi } from '../api/webhooks';
import type { WebhookEdit, WebhookScope, WebhookSecret } from '../api/webhooksTypes';
import { ChevronIcon } from '../components/icons';
import { DeliveryLog } from './webhook/DeliveryLog';
import { SecretOnce } from './webhook/SecretOnce';
import { SecretPanel } from './webhook/SecretPanel';
import { StatusPill } from './webhook/StatusPill';
import { TestEventPanel } from './webhook/TestEventPanel';
import { WebhookForm } from './webhook/WebhookForm';

type Load =
  | { state: 'loading' }
  | { state: 'missing' }
  | { state: 'failed'; message: string }
  | { state: 'ready'; view: WebhookEdit };

// The secret just shown, and what to do once it is read.
type Shown = { secret: WebhookSecret; title: string };

const tabClass = ({ isActive }: { isActive: boolean }) =>
  `border-b-2 px-3 py-2 text-sm font-bold no-underline ${
    isActive ? 'border-signal text-ink' : 'border-transparent text-ink-muted hover:text-ink'
  }`;

// The frame for /settings/webhooks/new, /:id and /:id/deliveries: breadcrumb, name, status, the Settings and
// Deliveries tabs. It loads the webhook once and hands it down.
export function WebhookPage() {
  const { id } = useParams();
  const { pathname, search } = useLocation();
  const navigate = useNavigate();
  const query = new URLSearchParams(search);
  const scope: WebhookScope = query.get('scope') === 'server' ? 'server' : 'user';
  const recordingId = query.get('recording');
  const onDeliveries = id !== undefined && pathname.endsWith('/deliveries');
  const [load, setLoad] = useState<Load>({ state: 'loading' });
  const [shown, setShown] = useState<Shown | null>(null);
  const [reRead, setReRead] = useState(0);
  const [logVersion, setLogVersion] = useState(0);
  const [previewHost, setPreviewHost] = useState<HTMLElement | null>(null);

  useEffect(() => {
    let current = true;
    const read = id === undefined ? webhooksApi.blank(scope) : webhooksApi.get(id);
    read
      .then((view) => current && setLoad({ state: 'ready', view }))
      .catch((e: unknown) => {
        if (!current) return;
        if (e instanceof ApiError && e.status === 404) setLoad({ state: 'missing' });
        else
          setLoad({ state: 'failed', message: e instanceof Error ? e.message : 'Request failed' });
      });
    return () => {
      current = false;
    };
  }, [id, scope, reRead]);

  if (load.state === 'loading') return <p className="text-meta text-ink-muted">Loading…</p>;
  if (load.state === 'missing') {
    return (
      <div className="grid gap-2">
        <h1 className="page-title">Webhook not found.</h1>
        <Link to="/settings/webhooks" className="text-signal-text font-semibold">
          Back to webhooks
        </Link>
      </div>
    );
  }
  if (load.state === 'failed') {
    return (
      <p role="alert" className="text-danger">
        {load.message}
      </p>
    );
  }

  const { view } = load;
  const isServer = view.scope === 'server';
  const listPath = isServer ? '/settings/server-webhooks' : '/settings/webhooks';
  const here = view.id === null ? null : `/settings/webhooks/${encodeURIComponent(view.id)}`;

  return (
    <div className="grid gap-4">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1 text-sm text-ink-muted">
        <Link to={listPath} className="font-bold text-signal-text">
          {isServer ? 'Server webhooks' : 'Webhooks'}
        </Link>
        <ChevronIcon size={14} />
        <span>{view.id === null ? 'New webhook' : view.name}</span>
      </nav>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="page-title">{view.id === null ? 'New webhook' : view.name}</h1>
        {view.status !== null && <StatusPill status={view.status} />}
        <TestEventPanel
          view={view}
          onSent={() => {
            setLogVersion((n) => n + 1);
            setReRead((n) => n + 1);
          }}
        />
      </div>
      {here !== null && (
        <nav aria-label="Webhook" className="flex gap-1 border-b border-edge">
          <NavLink to={here} end className={tabClass}>
            Settings
          </NavLink>
          <NavLink to={`${here}/deliveries`} className={tabClass}>
            Deliveries <span className="font-normal text-ink-muted">{view.deliveriesCount}</span>
          </NavLink>
        </nav>
      )}
      {shown !== null ? (
        <SecretOnce
          secret={shown.secret}
          title={shown.title}
          onDone={() => {
            const done = shown.secret.id;
            setShown(null);
            if (view.id === null) navigate(`/settings/webhooks/${encodeURIComponent(done)}`);
            else setReRead((n) => n + 1);
          }}
        />
      ) : onDeliveries && view.id !== null ? (
        <DeliveryLog webhookId={view.id} recordingId={recordingId} reloadKey={logVersion} />
      ) : (
        <div className="grid items-start gap-4 lg:grid-cols-[1fr_360px]">
          <WebhookForm
            view={view}
            previewHost={previewHost}
            onSaved={(saved) => setLoad({ state: 'ready', view: saved })}
            onCreated={(secret) => setShown({ secret, title: 'Webhook created' })}
            onDeleted={() => navigate(listPath)}
          >
            {view.id !== null && (
              <SecretPanel
                view={view}
                onRotated={(secret) => setShown({ secret, title: 'New signing secret' })}
              />
            )}
          </WebhookForm>
          <div className="grid gap-4">
            <div ref={setPreviewHost} className="panel p-4 empty:hidden" />
            <section className="panel grid gap-2 p-4">
              <h3 className="text-xs font-bold tracking-wider text-ink-muted uppercase">
                Check the signature
              </h3>
              <p className="text-meta text-ink-muted">
                Your receiver should check{' '}
                <code className="font-mono text-ink">webhook-signature</code> before it trusts a
                delivery.{' '}
                <Link to="/settings/webhooks/verify" className="font-bold text-signal-text">
                  How, with code
                </Link>
              </p>
            </section>
          </div>
        </div>
      )}
    </div>
  );
}
