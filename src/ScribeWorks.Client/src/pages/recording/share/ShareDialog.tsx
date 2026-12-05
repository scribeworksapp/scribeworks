import { useEffect, useRef, useState } from 'react';
import { sharingApi } from '../../../api/sharing';
import type { LinkScope as Scope, Sharing } from '../../../api/sharingTypes';
import { useMe } from '../../../SignInGate';
import { Avatar } from './Avatar';
import { LinkScope } from './LinkScope';
import { PersonPicker } from './PersonPicker';
import { CopyIcon } from './ShareIcons';

type Props = { recordingId: string; title?: string; onClose: () => void };

const FOOTER =
  'Viewers can read the transcript, play the audio and download the transcript. Only you can download the audio, rename, share or delete it.';
// Not in the mock-up: what the dialog says when the sharing view can't be loaded.
const LOAD_FAILED = "This recording can't be shared right now.";
const FOCUSABLE = 'button:not(:disabled), input:not(:disabled), [tabindex]:not([tabindex="-1"])';

function hostOf(url: string): string {
  try {
    return new URL(url).host;
  } catch {
    return 'this server';
  }
}

// W10: who can open this recording. Every change calls its endpoint and renders the view it returns.
export function ShareDialog({ recordingId, title, onClose }: Props) {
  const me = useMe();
  const [sharing, setSharing] = useState<Sharing | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [confirmingStop, setConfirmingStop] = useState(false);
  const dialog = useRef<HTMLDivElement>(null);
  const cancelStop = useRef<HTMLButtonElement>(null);
  const stopTrigger = useRef<HTMLButtonElement>(null);
  const wasConfirming = useRef(false);

  useEffect(() => {
    dialog.current?.focus();
  }, []);

  useEffect(() => {
    sharingApi.get(recordingId).then(setSharing, () => setLoadFailed(true));
  }, [recordingId]);

  // The inline confirm takes focus; cancelling gives it back to Stop sharing.
  useEffect(() => {
    if (confirmingStop) cancelStop.current?.focus();
    else if (wasConfirming.current) stopTrigger.current?.focus();
    wasConfirming.current = confirmingStop;
  }, [confirmingStop]);

  // Keys are read on the document so they work wherever focus is, even after a mutation disabled or removed the focused control.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const panel = dialog.current;
      if (!panel) return;
      if (e.key === 'Escape') {
        if (confirmingStop) setConfirmingStop(false);
        else onClose();
      } else if (e.key === 'Tab') {
        const items = Array.from(panel.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (items.length === 0) {
          e.preventDefault();
          panel.focus();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const at = document.activeElement;
        if (!at || !panel.contains(at) || at === panel) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && at === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && at === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [confirmingStop, onClose]);

  // When the focused control is removed or disabled by a change, keep focus in the dialog, on the panel.
  useEffect(() => {
    const panel = dialog.current;
    const at = document.activeElement;
    if (!panel || (at && panel.contains(at) && !(at as HTMLButtonElement).disabled)) return;
    panel.focus();
  });

  async function change(call: () => Promise<Sharing>, fallback: string, badRequest?: string) {
    setError(null);
    setBusy(true);
    try {
      setSharing(await call());
    } catch (e) {
      const status = e && typeof e === 'object' && 'status' in e ? e.status : 0;
      setError(status === 400 && badRequest ? badRequest : fallback);
    } finally {
      setBusy(false);
    }
  }

  async function copy() {
    if (!sharing) return;
    try {
      await navigator.clipboard.writeText(sharing.url);
      setCopied(true);
    } catch {
      setError("Couldn't copy the link.");
    }
  }

  const heading = title ? `Share “${title}”` : 'Share this recording';
  const locked = sharing === null || busy;

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4">
      <div
        ref={dialog}
        role="dialog"
        aria-modal="true"
        aria-label={heading}
        tabIndex={-1}
        className="panel grid max-h-full w-full max-w-lg gap-4 overflow-y-auto p-5 outline-none"
      >
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-lg font-semibold text-ink">{heading}</h2>
          <button type="button" aria-label="Close" onClick={onClose} className="text-ink-faint">
            ✕
          </button>
        </div>

        <PersonPicker
          addedIds={sharing?.people.map((p) => p.userId) ?? []}
          disabled={locked}
          onAdd={(id) =>
            change(
              () => sharingApi.addPeople(recordingId, [id]),
              "Couldn't add that person.",
              "That person can't be added.",
            )
          }
        />

        {(error || loadFailed) && (
          <p role="alert" className="text-meta text-danger">
            {loadFailed ? LOAD_FAILED : error}
          </p>
        )}

        {sharing && (
          <>
            <section aria-label="People with access" className="grid gap-1">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                People with access
              </h3>
              {me?.name && (
                <div className="flex items-center gap-3 border-b border-edge py-2">
                  <Avatar name={me.name} />
                  <span className="grid flex-1">
                    <b className="text-ink">{me.name} (you)</b>
                    <span className="text-meta text-ink-muted">{me.email}</span>
                  </span>
                  <span className="text-meta text-ink-muted">Owner</span>
                </div>
              )}
              {sharing.people.map((p) => (
                <div key={p.userId} className="flex items-center gap-3 border-b border-edge py-2">
                  <Avatar name={p.name} />
                  <span className="grid min-w-0 flex-1">
                    <b className="text-ink">{p.name}</b>
                    <span className="truncate text-meta text-ink-muted">
                      {p.email} · {p.openedLabel ?? p.addedLabel}
                    </span>
                  </span>
                  <span className="rounded-md border border-edge-strong px-2 py-1 text-meta text-ink">
                    Can view ▾
                  </span>
                  <button
                    type="button"
                    aria-label={`Remove ${p.name}`}
                    disabled={busy}
                    onClick={() =>
                      change(
                        () => sharingApi.removePerson(recordingId, p.userId),
                        "Couldn't remove that person.",
                      )
                    }
                    className="text-ink-faint disabled:opacity-60"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </section>

            <section aria-label="Link" className="grid gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">Link</h3>
              <LinkScope
                scope={sharing.linkScope}
                publicLinksEnabled={sharing.publicLinksEnabled}
                host={hostOf(sharing.url)}
                disabled={busy}
                onChange={(scope: Scope) =>
                  change(
                    () => sharingApi.setLinkScope(recordingId, scope),
                    "Couldn't change the link.",
                  )
                }
              />
              <div className="flex gap-2">
                <input
                  readOnly
                  aria-label="Link"
                  value={sharing.url}
                  className="min-w-0 flex-1 rounded-lg border border-edge bg-panel px-3 py-2 font-mono text-sm text-ink-muted"
                />
                <button
                  type="button"
                  onClick={copy}
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-edge px-3 py-1.5 text-sm text-ink disabled:opacity-60"
                >
                  <CopyIcon className="size-4" />
                  {copied ? 'Copied' : 'Copy link'}
                </button>
              </div>
            </section>

            <p className="text-meta text-ink-muted">{FOOTER}</p>

            {confirmingStop ? (
              <div
                role="alertdialog"
                aria-label="Stop sharing"
                className="grid gap-2 rounded-lg border border-danger p-3"
              >
                <p className="text-ink">
                  Remove everyone and turn the link back to people added only?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={async () => {
                      await change(() => sharingApi.stop(recordingId), "Couldn't stop sharing.");
                      setConfirmingStop(false);
                    }}
                    className="rounded-lg bg-danger px-3 py-1.5 text-sm font-semibold text-ground disabled:opacity-60"
                  >
                    Stop sharing
                  </button>
                  <button
                    ref={cancelStop}
                    type="button"
                    onClick={() => setConfirmingStop(false)}
                    className="rounded-lg border border-edge px-3 py-1.5 text-sm text-ink"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <div className="flex items-center justify-between border-t border-edge pt-3">
                <button
                  ref={stopTrigger}
                  type="button"
                  disabled={busy}
                  onClick={() => setConfirmingStop(true)}
                  className="text-sm font-semibold text-danger disabled:opacity-60"
                >
                  Stop sharing
                </button>
                <button
                  type="button"
                  onClick={onClose}
                  className="rounded-lg bg-signal px-4 py-1.5 text-sm font-semibold text-signal-ink"
                >
                  Done
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
