import { useCallback, useEffect, useRef, useState } from 'react';
import { getAdminVoice, setAdminVoice } from '../../../api/adminVoiceProfiles';
import type { AdminVoiceRequest, AdminVoiceView } from '../../../api/voiceProfileTypes';
import { ChecklistTicks } from './admin/ChecklistTicks';
import { KEYS_MISSING, errorCode, errorLine, profileCount } from './admin/adminErrors';
import { PolicyChangeDialog } from './admin/PolicyChangeDialog';
import { TurnOffDialog } from './admin/TurnOffDialog';

type Dialogs = 'off' | 'url' | null;

// Settings > This server > Voice profiles (W8, W9). Off, it is the form to turn voice profiles on; on, the policy link,
// the checklist as ticked, the months, the count and the way to turn off and delete every print. Every answer replaces
// the view, so what the server says is what shows.
export function AdminVoiceSection() {
  const [view, setView] = useState<AdminVoiceView | null>(null);
  const [failed, setFailed] = useState(false);
  const [url, setUrl] = useState('');
  const [ticks, setTicks] = useState<boolean[]>([]);
  const [months, setMonths] = useState('12');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const mounted = useRef(true);

  const show = useCallback((next: AdminVoiceView) => {
    setView(next);
    setUrl(next.policyUrl ?? '');
    setTicks(next.checklist.map(() => false));
    setMonths(String(next.unusedMonths));
  }, []);

  const load = useCallback(() => {
    getAdminVoice().then(
      (next) => {
        if (mounted.current) show(next);
      },
      () => {
        if (mounted.current) setFailed(true);
      },
    );
  }, [show]);

  useEffect(() => {
    mounted.current = true;
    load();
    return () => {
      mounted.current = false;
    };
  }, [load]);

  if (failed) {
    return (
      <div data-testid="admin-voice-section" className="grid gap-3">
        <p role="alert">Couldn't load voice profiles.</p>
        <div>
          <button
            type="button"
            className="btn-ghost"
            onClick={() => {
              setFailed(false);
              load();
            }}
          >
            Try again
          </button>
        </div>
      </div>
    );
  }
  if (!view) return <div data-testid="admin-voice-section" />;

  // keepMonths: typed months still waiting for their own PUT, which the answer must not overwrite.
  const send = async (request: AdminVoiceRequest, keepMonths?: string): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      const next = await setAdminVoice(request);
      if (mounted.current) {
        show(next);
        if (keepMonths !== undefined) setMonths(keepMonths);
      }
      return true;
    } catch (caught) {
      if (!mounted.current) return false;
      if (errorCode(caught) === KEYS_MISSING) {
        // The key folder went away after this page loaded: the reloaded view says so.
        setDialog(null);
        load();
      } else {
        setError(errorLine(caught));
      }
      return false;
    } finally {
      if (mounted.current) setBusy(false);
    }
  };

  const monthsNumber = Number(months);
  const monthsChanged = monthsNumber !== view.unusedMonths;
  const urlChanged = url.trim() !== (view.policyUrl ?? '');
  const allTicked = ticks.length > 0 && ticks.every(Boolean);
  const count = profileCount(view.profilesLabel);

  const turnOn = () =>
    send({
      enabled: true,
      policyUrl: url.trim(),
      checklist: true,
      unusedMonths: monthsNumber,
    });

  const save = async () => {
    // A changed link is sent first, then the months.
    if (
      urlChanged &&
      (await send({ policyUrl: url.trim(), checklist: true }, monthsChanged ? months : undefined))
    ) {
      setDialog(null);
      if (monthsChanged) await send({ unusedMonths: monthsNumber });
    } else if (!urlChanged) {
      await send({ unusedMonths: monthsNumber });
    }
  };

  const openDialog = (next: Dialogs) => {
    setError(null);
    setDialog(next);
  };

  const monthsField = (
    <div className="flex flex-wrap items-center gap-2 text-ink">
      <label htmlFor="voice-unused-months">Delete a profile after</label>
      <input
        id="voice-unused-months"
        type="number"
        min={1}
        max={24}
        className="field w-20"
        value={months}
        onChange={(event) => setMonths(event.target.value)}
      />
      <span>months without signing in (1–24)</span>
    </div>
  );

  const errorNote = error && dialog === null && (
    <p role="alert" className="text-meta text-danger">
      {error}
    </p>
  );

  return (
    <div data-testid="admin-voice-section" className="panel grid gap-4 p-6">
      <p className="text-meta text-ink-muted">
        Lets each person on this server make a voice profile of their own voice, so they're labelled
        You in their own recordings. Only they can make it, see it or delete it.
      </p>

      <div className="flex items-center justify-between gap-3 border-t border-edge pt-4">
        <div>
          <div id="voice-switch-label" className="font-bold text-ink">
            Voice profiles
          </div>
          <div className="text-meta text-ink-muted">
            {view.enabled
              ? `On · ${view.turnedOnLabel ?? ''}`
              : 'Off · Nobody can make or use a voice profile.'}
          </div>
        </div>
        {view.enabled ? (
          <div className="flex items-center gap-2">
            <button
              type="button"
              role="switch"
              aria-checked
              aria-labelledby="voice-switch-label"
              className="btn-ghost"
              onClick={() => openDialog('off')}
            >
              On
            </button>
            <button
              type="button"
              className="btn-ghost text-danger"
              onClick={() => openDialog('off')}
            >
              Turn off and delete all voice prints
            </button>
          </div>
        ) : (
          <button
            type="button"
            role="switch"
            aria-checked={false}
            aria-labelledby="voice-switch-label"
            className="btn-signal"
            disabled={busy || !view.keyStoreReady || !url.trim() || !allTicked}
            onClick={() => void turnOn()}
          >
            Turn on
          </button>
        )}
      </div>

      {!view.enabled && !view.keyStoreReady && view.keyStoreLabel && (
        <p
          role="status"
          data-testid="voice-keys-off"
          className="rounded-panel border border-edge-strong bg-ground p-3 text-meta text-ink"
        >
          {view.keyStoreLabel}
        </p>
      )}

      {view.unreadableLabel && (
        <p
          role="status"
          data-testid="voice-unreadable"
          className="rounded-panel border border-edge-strong bg-ground p-3 text-meta text-ink"
        >
          <b>{view.unreadableLabel}</b> Check that SCRIBEWORKS_VOICE_KEYS_DIR is the same folder on
          every instance. People with an unreadable print are asked to make it again.
        </p>
      )}

      <div className="grid gap-1.5">
        <label htmlFor="voice-policy-url" className="text-meta font-bold text-ink">
          Retention policy link (required)
        </label>
        <input
          id="voice-policy-url"
          type="url"
          className="field max-w-xl"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
        <span className="text-meta text-ink-muted">
          {view.enabled
            ? 'Changing it asks everyone to sign again.'
            : "Shown on everyone's consent screen. Publish it where people here can read it."}
        </span>
      </div>

      {view.enabled ? (
        <div className="grid gap-1.5">
          <div className="text-meta font-bold text-ink">
            Operator checklist · {view.checklistLabel}
          </div>
          {urlChanged ? (
            <p className="text-meta text-ink-muted">
              You'll tick the checklist again when you save.
            </p>
          ) : (
            <ChecklistTicks
              labels={view.checklist}
              ticks={view.checklist.map(() => true)}
              disabled
            />
          )}
        </div>
      ) : (
        <ChecklistTicks
          labels={view.checklist}
          ticks={ticks}
          onChange={(index, ticked) =>
            setTicks((current) => current.map((value, i) => (i === index ? ticked : value)))
          }
        />
      )}

      {monthsField}
      {!view.enabled && (
        <p className="text-meta text-ink-muted">
          Turn on stays dimmed until the link is filled in and all three are ticked. Turning on is
          logged with your name, the link and the ticks.
        </p>
      )}
      {errorNote}

      {view.enabled && (
        <>
          <div>
            <button
              type="button"
              className="btn-signal"
              disabled={busy || (!urlChanged && !monthsChanged) || !url.trim()}
              onClick={() => (urlChanged ? openDialog('url') : void save())}
            >
              Save
            </button>
          </div>
          <div className="flex items-start gap-3 rounded-panel border border-edge bg-ground p-3">
            <div className="grid gap-0.5">
              <b className="text-ink">{view.profilesLabel}</b>
              <span className="text-meta text-ink-muted">
                You can't see who. Only each person can see or delete their own.
              </span>
            </div>
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-edge pt-3 text-meta text-ink-muted">
        <span>You run this server, so you're responsible for this data.</span>
        <a href={view.lawUrl} target="_blank" rel="noreferrer" className="font-bold text-signal">
          Voice profiles and the law
        </a>
      </div>

      {dialog === 'off' && (
        <TurnOffDialog
          count={count}
          busy={busy}
          error={error}
          onConfirm={() =>
            void send({ enabled: false, confirm: 'DELETE' }).then((ok) => ok && setDialog(null))
          }
          onClose={() => setDialog(null)}
        />
      )}
      {dialog === 'url' && (
        <PolicyChangeDialog
          count={count}
          labels={view.checklist}
          busy={busy}
          error={error}
          onConfirm={() => void save()}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
