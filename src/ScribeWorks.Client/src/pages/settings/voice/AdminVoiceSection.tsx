import { useCallback, useEffect, useRef, useState } from 'react';
import { getAdminVoice, setAdminVoice } from '../../../api/adminVoiceProfiles';
import type { AdminVoiceRequest, AdminVoiceView } from '../../../api/voiceProfileTypes';
import { AlertIcon, LockIcon, TrashIcon, UsersIcon } from '../../../components/icons';
import { AdminSharedCard } from './admin/AdminSharedCard';
import { ChecklistTicks } from './admin/ChecklistTicks';
import { KeyBox } from './admin/KeyBox';
import { KEYS_MISSING, errorCode, errorLine, profileCount } from './admin/adminErrors';
import { PolicyChangeDialog } from './admin/PolicyChangeDialog';
import { SwitchPill } from './admin/SwitchPill';
import { TurnOffDialog } from './admin/TurnOffDialog';
import { LawLink } from './LawLink';

type Dialogs = 'off' | 'url' | null;

const FIELD_LABEL = 'text-xs font-semibold text-ink-muted';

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
        // The key store went away after this page loaded: the reloaded view says so.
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
    <div className="flex flex-wrap items-center gap-2 text-meta text-ink-dim">
      <label htmlFor="voice-unused-months">Delete a profile after</label>
      <input
        id="voice-unused-months"
        type="number"
        min={1}
        max={24}
        className="field w-16 py-1.5 text-center tabular-nums"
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

  const keysOff = !view.enabled && !view.keyStoreReady && view.keyStoreLabel;
  const linkHelp = !view.enabled
    ? "Shown on everyone's consent screen. Publish it where people here can read it."
    : urlChanged
      ? 'A new link asks everyone with a profile to sign again. Tick the checklist again to save it.'
      : "Shown on everyone's consent screen. Changing it asks everyone to sign again.";

  const card = (
    <div data-testid="admin-voice-section" className="panel grid gap-3.5 px-6 py-[22px]">
      <h2 className="text-lg font-bold text-ink">Voice profiles</h2>
      <p className="text-meta text-ink-muted">
        Lets each person on this server make a voice profile of their own voice, so they're labelled
        You in their own recordings. Only they can make it, see it or delete it.
      </p>

      {keysOff && (
        <KeyBox
          testId="voice-keys-off"
          icon={<LockIcon className="size-3.5" />}
          title="Voice prints need somewhere to keep their keys"
          line={keysOff}
        />
      )}
      {view.unreadableLabel && (
        <KeyBox
          testId="voice-unreadable"
          icon={<AlertIcon className="size-3.5" />}
          title={view.unreadableLabel}
          line={`Check that every instance uses the same S3 bucket or SCRIBEWORKS_VOICE_KEYS_DIR folder. People with an unreadable print are asked to make it again.`}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-edge pt-3.5">
        <div className="grid gap-0.5">
          <div id="voice-switch-label" className="text-sm font-bold text-ink">
            Voice profiles
          </div>
          <div className="text-meta text-ink-muted">
            <SwitchPill on={view.enabled} />
            <span>
              {view.enabled ? view.turnedOnLabel : 'Nobody can make or use a voice profile.'}
            </span>
          </div>
        </div>
        {view.enabled ? (
          <button
            type="button"
            className="btn-ghost gap-1.5 border-danger text-danger"
            onClick={() => openDialog('off')}
          >
            <TrashIcon className="size-3.5" />
            Turn off and delete all voice prints
          </button>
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

      <div className="grid gap-1.5">
        <label htmlFor="voice-policy-url" className={FIELD_LABEL}>
          Retention policy link (required)
        </label>
        <input
          id="voice-policy-url"
          type="url"
          className="field max-w-[560px]"
          value={url}
          onChange={(event) => setUrl(event.target.value)}
        />
        <span className="text-meta text-ink-muted">{linkHelp}</span>
      </div>

      <div className="grid gap-2">
        <span className={FIELD_LABEL}>
          {view.enabled
            ? `Operator checklist · ${view.checklistLabel ?? ''}`
            : 'Before you turn it on'}
        </span>
        <ChecklistTicks
          labels={view.checklist}
          lawUrl={view.lawUrl}
          ticks={view.enabled ? view.checklist.map(() => true) : ticks}
          disabled={view.enabled}
          onChange={(index, ticked) =>
            setTicks((current) => current.map((value, i) => (i === index ? ticked : value)))
          }
        />
      </div>

      {monthsField}
      {!view.enabled && (
        <p className="text-meta text-ink-muted">
          {keysOff
            ? 'Turn on stays dimmed while the keys have nowhere to go, even with the link and the three ticks.'
            : 'Turn on stays dimmed until the link is filled in and all three are ticked. Turning on is logged with your name, the link and the ticks.'}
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
          <div className="grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-0.5 rounded-[10px] border border-edge bg-ground px-3 py-2.5">
            <UsersIcon className="row-span-2 size-4.5 text-ink-muted" />
            <b className="text-sm text-ink">{view.profilesLabel}</b>
            <span className="text-meta text-ink-muted">
              You can't see who. Only each person can see or delete their own.
            </span>
          </div>
          <p className="flex flex-wrap items-center gap-1.5 text-meta text-ink-muted">
            <span>You run this server, so you're responsible for this data.</span>
            <LawLink href={view.lawUrl} icon />
          </p>
        </>
      )}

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
          lawUrl={view.lawUrl}
          busy={busy}
          error={error}
          onConfirm={() => void save()}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );

  if (!view.shared) return card;
  return (
    <div className="grid gap-6">
      {card}
      <AdminSharedCard view={view} onView={setView} />
    </div>
  );
}
