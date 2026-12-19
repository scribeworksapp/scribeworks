import { useEffect, useRef, useState } from 'react';
import { setAdminShared } from '../../../../api/adminVoiceProfiles';
import type { AdminSharedRequest, AdminVoiceView } from '../../../../api/voiceProfileTypes';
import { errorCode } from './adminErrors';
import { AddPlaceDialog } from './AddPlaceDialog';
import { ChecklistTicks } from './ChecklistTicks';
import { PlaceChips } from './PlaceChips';
import { sharedErrorLine } from './sharedAdminErrors';
import { SwitchPill } from './SwitchPill';
import { TurnOffSharedDialog } from './TurnOffSharedDialog';

export type AdminSharedCardProps = {
  view: AdminVoiceView;
  // The view the server answers with after the admin changes shared matching.
  onView: (view: AdminVoiceView) => void;
};

type Dialogs = { kind: 'off' } | { kind: 'add'; place: string } | null;

const FIELD_LABEL = 'text-sm font-bold text-ink';

// The second card under Voice profiles: the server-wide switch for shared matching (W1, W2, W2b, W2c). Every answer
// replaces the view, so what the server says is what shows. The card is not drawn while view.shared is null, which
// also drops any dialog it had open.
export function AdminSharedCard({ view, onView }: AdminSharedCardProps) {
  const shared = view.shared;
  const [draft, setDraft] = useState<string[] | null>(null);
  const [text, setText] = useState('');
  const [ticks, setTicks] = useState<boolean[]>([]);
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dialog, setDialog] = useState<Dialogs>(null);
  const refocus = useRef(false);
  const heading = useRef<HTMLHeadingElement>(null);

  // After turning off, Turn on is dimmed and can't take focus, so the heading does.
  useEffect(() => {
    if (refocus.current) {
      refocus.current = false;
      heading.current?.focus();
    }
  });

  if (!shared) return null;

  const places = draft ?? shared.places;
  const boxes =
    ticks.length === shared.checklist.length ? ticks : shared.checklist.map(() => false);
  const allTicked = boxes.length > 0 && boxes.every(Boolean);
  const lawUrl = `${view.lawUrl}#shared-matching`;

  const send = async (request: AdminSharedRequest): Promise<boolean> => {
    setBusy(true);
    setError(null);
    try {
      onView(await setAdminShared(request));
      return true;
    } catch (caught) {
      setError(sharedErrorLine(errorCode(caught)));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const turnOn = () =>
    send({ enabled: true, places, checklist: true }).then((ok) => ok && setDraft(null));

  const add = (place: string) => {
    if (shared.enabled) {
      setError(null);
      setDialog({ kind: 'add', place });
    } else {
      setDraft([...places, place]);
      setText('');
    }
  };

  const remove = (place: string) => {
    const next = places.filter((p) => p !== place);
    if (shared.enabled) void send({ places: next });
    else setDraft(next);
  };

  const confirmAdd = (place: string) =>
    void send({ places: [...places, place] }).then((ok) => {
      if (ok) {
        setDialog(null);
        setText('');
      }
    });

  const confirmOff = () =>
    void send({ enabled: false }).then((ok) => {
      if (ok) {
        setDialog(null);
        setDraft(null);
        setTicks([]);
        setEditing(false);
        refocus.current = true;
      }
    });

  const switchButton = shared.enabled ? (
    <button
      type="button"
      className="btn-ghost border-danger text-danger"
      onClick={() => {
        setError(null);
        setDialog({ kind: 'off' });
      }}
    >
      Turn off shared matching
    </button>
  ) : (
    <button
      type="button"
      role="switch"
      aria-checked={false}
      aria-labelledby="shared-switch-label"
      className="btn-signal"
      disabled={busy || !allTicked || places.length === 0}
      onClick={() => void turnOn()}
    >
      Turn on
    </button>
  );

  const errorNote = error && dialog === null && (
    <p role="alert" className="text-meta text-danger">
      {error}
    </p>
  );

  return (
    <div data-testid="admin-shared-card" className="panel grid gap-3.5 px-6 py-[22px]">
      <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2">
        <div className="grid gap-1">
          <h2
            id="shared-switch-label"
            ref={heading}
            tabIndex={-1}
            className="text-lg font-bold text-ink outline-none"
          >
            Shared matching
          </h2>
          {shared.enabled ? (
            <div className="text-meta text-ink-muted">
              <SwitchPill on />
              <span>{shared.turnedOnLabel}</span>
            </div>
          ) : (
            <p className="text-meta text-ink-muted">
              Also names people in their colleagues' recordings. It covers only the people who sign
              for it themselves. Everyone else stays "Speaker 2", as now.
            </p>
          )}
        </div>
        {shared.enabled && switchButton}
      </div>

      {shared.enabled ? (
        <>
          <dl className="grid grid-cols-[7rem_minmax(0,1fr)] gap-x-4 gap-y-2 border-t border-edge pt-3.5 text-sm">
            <dt className="text-ink-muted">Covers</dt>
            <dd className="text-ink">{shared.coversLabel}</dd>
            <dt className="text-ink-muted">Not open to</dt>
            <dd className="grid gap-2 text-ink">
              {editing ? (
                <>
                  <PlaceChips
                    places={places}
                    text={text}
                    onText={setText}
                    disabled={busy}
                    onAdd={add}
                    onRemove={remove}
                  />
                  <div>
                    <button type="button" className="btn-ghost" onClick={() => setEditing(false)}>
                      Done
                    </button>
                  </div>
                </>
              ) : (
                <span>
                  {shared.places.join(', ')} ·{' '}
                  <button
                    type="button"
                    className="font-semibold text-signal-text"
                    onClick={() => setEditing(true)}
                  >
                    Edit
                  </button>
                </span>
              )}
            </dd>
            <dt className="text-ink-muted">Checklist</dt>
            <dd className="text-ink">{shared.checklistLabel}</dd>
          </dl>
          {errorNote}
          <div className="grid gap-0.5 rounded-[10px] border border-edge bg-ground px-3.5 py-3">
            <b className="text-sm text-ink">{shared.signedLabel}</b>
            <span className="text-meta text-ink-muted">
              This page doesn't say who. You may recognise a name in a recording you can open.
            </span>
          </div>
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-edge pt-3.5">
            <div className="grid gap-0.5">
              <div className={FIELD_LABEL}>Shared matching</div>
              <div className="text-meta text-ink-muted">
                Off · People are named in their own recordings only.
              </div>
            </div>
            {switchButton}
          </div>
          <div className="grid gap-0.5 rounded-[10px] border border-edge bg-ground px-3.5 py-3">
            <b className="text-sm text-ink">It covers the whole server</b>
            <span className="text-meta text-ink-muted">{shared.coversLabel}</span>
          </div>
          <div className="grid gap-2">
            <label htmlFor="shared-add-place" className={FIELD_LABEL}>
              Who can't sign up for it
            </label>
            <PlaceChips
              places={places}
              text={text}
              onText={setText}
              disabled={busy}
              onAdd={add}
              onRemove={remove}
            />
            <span className="text-meta text-ink-muted">
              People confirm that they live and work outside these places. ScribeWorks doesn't
              check. They can still have a profile for their own recordings.
            </span>
          </div>
          <div className="grid gap-2">
            <span className={FIELD_LABEL}>Before you turn it on</span>
            <ChecklistTicks
              labels={shared.checklist}
              lawUrl={lawUrl}
              ticks={boxes}
              onChange={(index, ticked) =>
                setTicks(boxes.map((value, i) => (i === index ? ticked : value)))
              }
            />
          </div>
          {errorNote}
          <p className="border-t border-edge pt-3.5 text-meta text-ink-muted">
            Turn on stays dimmed until all four are ticked. It's logged with your name, the places
            and the ticks. You run this server, so you're responsible for this data.
          </p>
        </>
      )}

      {dialog?.kind === 'off' && (
        <TurnOffSharedDialog
          profiles={shared.profileCount}
          signed={shared.signedCount}
          busy={busy}
          error={error}
          onConfirm={confirmOff}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === 'add' && (
        <AddPlaceDialog
          place={dialog.place}
          signed={shared.signedCount}
          busy={busy}
          error={error}
          onConfirm={() => confirmAdd(dialog.place)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
