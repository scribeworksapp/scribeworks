import { useRef, useState } from 'react';
import type { SpeakerRow } from '../../../api/recordingsTypes';
import { identify } from '../../../api/speakers';
import { MoreIcon, PencilIcon, PlayIcon, RotateIcon, WarnIcon } from '../../../components/icons';
import { IdentifyAgainDialog, identifyErrorText } from './IdentifyAgainDialog';
import { IsThisYou } from './IsThisYou';
import { MatchChip } from './MatchChip';
import { MatchNote } from './MatchNote';
import { NotMeMenuItem } from './NotMeMenuItem';
import { useSpeakerActions } from './SpeakerActions';
import { SpeakerAvatar } from './SpeakerAvatar';
import { testIds } from './testIds';

// The side panel's Speakers card: one row per speaker, and the words for every state the speakers can be in.
export function SpeakersCard() {
  const { recording, apply } = useSpeakerActions();
  const { speakers } = recording;
  const [asking, setAsking] = useState<{ expected: number | null } | null>(null);
  const [retryError, setRetryError] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);
  const headingRef = useRef<HTMLHeadingElement>(null);
  // An undo removes the control that was pressed, so focus goes to the card's heading.
  const focusHeading = () => headingRef.current?.focus();

  const retry = async () => {
    setRetrying(true);
    setRetryError(null);
    try {
      apply(await identify(recording.id, true, null));
    } catch (error) {
      setRetryError(identifyErrorText(error));
    } finally {
      setRetrying(false);
    }
  };

  const heading = speakers.rows.length > 0 ? `Speakers · ${speakers.rows.length}` : 'Speakers';
  const oneSpeaker = speakers.state === 'done' && speakers.rows.length === 1;
  const owner = recording.access === 'owner';
  // The server finds speakers from the audio, so it refuses a recording whose audio stayed on the phone (W10).
  const noAudio = recording.audioUrl === null;

  return (
    <section
      aria-label="Speakers"
      data-testid={testIds.speakersCard}
      data-state={speakers.state}
      className="panel p-4"
    >
      <div className="flex items-center justify-between gap-2">
        <h2
          ref={headingRef}
          tabIndex={-1}
          className="text-xs font-bold outline-none tracking-widest text-ink-muted uppercase"
        >
          {heading}
        </h2>
        {owner && speakers.state === 'done' && !oneSpeaker && speakers.rows.length > 0 && (
          <button
            type="button"
            className="text-meta font-semibold text-ink-muted underline disabled:no-underline disabled:opacity-60"
            disabled={noAudio}
            onClick={() => setAsking({ expected: null })}
          >
            Identify again
          </button>
        )}
      </div>

      {speakers.sourceTag && (
        <p className="mt-2 w-fit rounded-full border border-edge px-2.5 py-0.5 text-meta font-semibold text-ink-muted">
          {speakers.sourceTag}
        </p>
      )}

      {speakers.state === 'none' && (
        <p className="mt-3 text-sm text-ink-muted">Speakers have not been identified yet.</p>
      )}

      {(speakers.state === 'queued' || speakers.state === 'running') && (
        <div className="mt-3 grid gap-2" role="status">
          <p className="w-fit rounded-full bg-info-soft px-3 py-1 text-sm font-semibold text-info">
            {speakers.state === 'queued'
              ? 'Waiting to identify speakers'
              : `Identifying speakers${speakers.progressPct === null ? '' : ` ${speakers.progressPct}%`}`}
          </p>
          {speakers.progressPct !== null && (
            <div
              role="progressbar"
              aria-label="Identifying speakers"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={speakers.progressPct}
              className="h-1.5 overflow-hidden rounded-full bg-edge"
            >
              <div className="h-full bg-info" style={{ width: `${speakers.progressPct}%` }} />
            </div>
          )}
          {speakers.statusLabel && (
            <p className="text-meta text-ink-muted">{speakers.statusLabel}</p>
          )}
        </div>
      )}

      {speakers.state === 'done' && speakers.rows.length === 0 && (
        <p className="mt-3 text-sm text-ink-muted">No speakers found</p>
      )}

      {speakers.state === 'failed' && (
        <div className="mt-3 grid gap-2">
          <div className="flex items-start gap-2 rounded-xl bg-danger-soft px-3 py-2">
            <WarnIcon size={16} className="mt-0.5 flex-none text-danger" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-danger">Couldn’t identify speakers</p>
              {speakers.errorLabel && <p className="text-meta text-ink">{speakers.errorLabel}</p>}
            </div>
          </div>
          {retryError && (
            <p role="alert" className="text-meta text-danger">
              {retryError}
            </p>
          )}
          {owner && (
            <div>
              <button
                type="button"
                className="btn-ghost inline-flex items-center gap-1.5"
                disabled={retrying}
                onClick={() => void retry()}
              >
                <RotateIcon size={14} />
                Retry
              </button>
            </div>
          )}
        </div>
      )}

      {speakers.state === 'needs_audio' && (
        <div className="mt-3 grid gap-2">
          <p className="w-fit rounded-full bg-wait-soft px-3 py-1 text-sm font-semibold text-wait">
            Needs the audio
          </p>
          {speakers.statusLabel && (
            <p className="text-meta text-ink-muted">{speakers.statusLabel}</p>
          )}
        </div>
      )}

      {speakers.rows.length > 0 && (
        <ul className="mt-3 grid gap-1">
          {speakers.rows.map((row) => (
            <SpeakerListRow
              key={row.id}
              row={row}
              onlyOne={speakers.rows.length === 1}
              onUndone={focusHeading}
            />
          ))}
        </ul>
      )}

      {speakers.state === 'done' && (
        <>
          {owner && oneSpeaker && (
            <p className="mt-3 text-meta text-ink-muted">
              One speaker. Wrong?{' '}
              <button
                type="button"
                className="font-semibold underline disabled:no-underline disabled:opacity-60"
                disabled={noAudio}
                onClick={() => setAsking({ expected: 2 })}
              >
                Identify again with 2 or more speakers
              </button>
            </p>
          )}
          {owner && speakers.rows.length > 0 && !oneSpeaker && (
            <p className="mt-3 border-t border-edge pt-3 text-meta text-ink-muted">
              Wrong person on a line? Select the lines and move them. Two speakers who are one
              person: ⋯ › Merge.
            </p>
          )}
          {speakers.footerLabel && (
            <p className="mt-3 border-t border-edge pt-3 text-meta text-ink-muted">
              {speakers.footerLabel}
            </p>
          )}
          <MatchNote speakers={speakers} onUndone={focusHeading} />
          {speakers.shortLabel && (
            <p className="mt-3 rounded-lg border border-edge px-3 py-2 text-meta text-ink">
              {speakers.shortLabel}
            </p>
          )}
        </>
      )}

      {asking !== null && (
        <IdentifyAgainDialog initialExpected={asking.expected} onClose={() => setAsking(null)} />
      )}
    </section>
  );
}

function SpeakerListRow({
  row,
  onlyOne,
  onUndone,
}: {
  row: SpeakerRow;
  onlyOne: boolean;
  onUndone: () => void;
}) {
  const { recording, openName, openMerge, playClip } = useSpeakerActions();
  const owner = recording.access === 'owner';
  const [open, setOpen] = useState(false);
  const sample = recording.audioUrl !== null ? row.samples[0] : undefined;
  const iconButton =
    'inline-flex rounded p-1 text-ink-muted hover:bg-ground hover:text-ink focus-visible:bg-ground';
  return (
    <li
      data-speaker-id={row.id}
      aria-label={row.label}
      className="group grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-2 gap-y-0.5 py-1"
    >
      <span className="row-span-3 self-start">
        <SpeakerAvatar row={row} size="lg" />
      </span>
      <span className="flex min-w-0 flex-wrap items-center gap-x-2 text-sm">
        {row.name === null ? (
          <>
            <span className="font-semibold whitespace-nowrap text-ink-muted italic">
              {row.label}
            </span>
            {owner && (
              <button
                type="button"
                className="flex-none font-semibold text-signal-text"
                onClick={() => openName(row.id)}
              >
                Name…
              </button>
            )}
          </>
        ) : (
          <span className="truncate font-semibold text-ink">{row.name}</span>
        )}
        {row.isYou && (
          <span className="rounded-full border border-edge px-1.5 text-[10.5px] text-ink-muted">
            You
          </span>
        )}
        <MatchChip row={row} tip="below" />
        {onlyOne && (
          <span className="rounded-full bg-info-soft px-1.5 text-[10.5px] font-semibold text-info">
            One speaker
          </span>
        )}
      </span>
      {owner ? (
        <span className="relative inline-flex gap-0.5 group-focus-within:opacity-100 group-hover:opacity-100 [@media(hover:hover)]:opacity-0">
          <button
            type="button"
            aria-label={`Rename ${row.label}`}
            title="Rename"
            className={iconButton}
            onClick={() => openName(row.id)}
          >
            <PencilIcon size={15} />
          </button>
          <button
            type="button"
            aria-label={`Play a sample of ${row.label}`}
            title="Play a sample"
            disabled={!sample}
            className={`${iconButton} disabled:opacity-40`}
            onClick={() => sample && playClip(sample.startMs, sample.endMs)}
          >
            <PlayIcon size={15} />
          </button>
          {(!onlyOne || row.match === 'matched') && (
            <button
              type="button"
              aria-label={`Actions for ${row.label}`}
              title="More"
              aria-haspopup="menu"
              aria-expanded={open}
              className={iconButton}
              onClick={() => setOpen(!open)}
              onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}
            >
              <MoreIcon size={15} />
            </button>
          )}
          {open && (
            <div
              role="menu"
              aria-label={`Actions for ${row.label}`}
              className="panel absolute top-full right-0 z-10 grid min-w-40 p-1 text-sm"
              onKeyDown={(event) => event.key === 'Escape' && setOpen(false)}
            >
              {!onlyOne && (
                <button
                  type="button"
                  role="menuitem"
                  className="rounded px-2 py-1 text-left"
                  onClick={() => {
                    setOpen(false);
                    openMerge(row.id);
                  }}
                >
                  Merge into…
                </button>
              )}
              <NotMeMenuItem row={row} onClose={() => setOpen(false)} onUndone={onUndone} />
            </div>
          )}
        </span>
      ) : (
        <span />
      )}
      <span
        aria-hidden="true"
        className="col-span-2 col-start-2 h-1 overflow-hidden rounded-full bg-edge"
      >
        <span
          className="block h-full"
          style={{ width: `${row.sharePct}%`, background: `var(--color-speaker-${row.tint}-ink)` }}
        />
      </span>
      <span className="col-span-2 col-start-2 text-meta text-ink-muted tabular-nums">
        {row.talkLabel} · {row.sharePct}%
      </span>
      {row.match === 'suggested' && (
        <span className="col-span-2 col-start-2">
          <IsThisYou row={row} />
        </span>
      )}
    </li>
  );
}
