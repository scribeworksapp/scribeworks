import { useEffect, useRef, useState } from 'react';
import { adminCorrectionsApi } from '../../../api/adminCorrections';
import type { CorrectedWord, CorrectionsPageView } from '../../../api/adminCorrectionsTypes';
import { vocabularyApi } from '../../../api/vocabulary';
import type { UpdateTermRequest } from '../../../api/vocabularyTypes';
import { Dialog } from '../../../components/Dialog';
import { useToast } from '../../../components/Toast';
import type { SectionProps } from '../../SettingsPage';
import { TermForm } from '../vocabulary/TermForm';
import { ExportPanel } from './ExportPanel';
import { CorrectionsTables } from './CorrectionsTables';
import { CorrectionsWords } from './CorrectionsWords';

const LOAD_FAILED = "Couldn't load this. Try again.";
const SAVE_FAILED = "Couldn't save. Try again.";
const RANGES = [
  { days: 30, label: 'Last 30 days' },
  { days: 90, label: 'Last 90 days' },
  { days: 365, label: 'Last 12 months' },
];

function people(count: number) {
  return count === 1 ? '1 person' : `${count} people`;
}

// "The 4 people who joined", "The 1 person who joined".
const joinedPeople = (count: number) => `${people(count)} who joined`;

function Notice({ title, children }: { title: string; children: string }) {
  return (
    <div className="panel grid justify-items-center gap-1 px-6 py-10 text-center">
      <b className="text-ink">{title}</b>
      <p className="max-w-lg text-meta text-ink-muted">{children}</p>
    </div>
  );
}

function Tile({ title, count, label }: { title: string; count: number; label: string }) {
  return (
    <div className="panel grid gap-1 p-4">
      <span className="text-meta text-ink-muted">{title}</span>
      <b className="text-2xl text-ink">{count.toLocaleString('en-US')}</b>
      <span className="text-meta text-ink-muted">{label}</span>
    </div>
  );
}

// Settings > Corrections (W13 to W15, W17, W18): what the people who joined "Help improve transcription" changed. Admins
// only, and always shown to them: the server switch lives here, so it must stay reachable while it is off (D40).
export function CorrectionsSection(props: SectionProps) {
  void props;
  const toast = useToast();
  const [days, setDays] = useState(90);
  const [view, setView] = useState<CorrectionsPageView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [adding, setAdding] = useState<CorrectedWord | null>(null);
  const [reload, setReload] = useState(0);
  const newest = useRef(0);

  useEffect(() => {
    const mine = ++newest.current;
    adminCorrectionsApi.get(days).then(
      (v) => {
        if (mine !== newest.current) return;
        setLoadError(null);
        setView(v);
      },
      () => {
        if (mine === newest.current) setLoadError(LOAD_FAILED);
      },
    );
  }, [days, reload]);

  // The PUT always answers with the 90-day figures, so the page is read again for the period on screen. Bumping `newest`
  // first drops any read still in flight: it would show the switch as it was before.
  async function setEnabled(enabled: boolean) {
    const mine = ++newest.current;
    setBusy(true);
    setError(null);
    try {
      let saved: CorrectionsPageView;
      try {
        saved = await adminCorrectionsApi.setEnabled(enabled);
      } catch {
        setError(SAVE_FAILED);
        return;
      }
      try {
        const fresh = await adminCorrectionsApi.get(days);
        if (mine === newest.current) setView(fresh);
      } catch {
        // The save went through: show the switch as saved, with the 90-day figures the PUT answered with.
        if (mine === newest.current) {
          setDays(90);
          setView(saved);
          setLoadError(LOAD_FAILED);
        }
      }
    } finally {
      setAsking(false);
      setBusy(false);
    }
  }

  async function addWord(request: UpdateTermRequest, cleanUpRecordingIds: string[]) {
    const result = await vocabularyApi.add({
      list: 'server',
      ...request,
      source: 'typed',
      fromRecordingId: null,
      cleanUpRecordingIds,
    });
    setAdding(null);
    toast.show({ message: result.toastLabel });
    setReload((n) => n + 1);
  }

  if (!view) {
    return (
      <section aria-label="Corrections" data-testid="corrections-section">
        {loadError ? (
          <p role="alert" className="text-meta text-danger">
            {loadError}
          </p>
        ) : (
          <p className="text-meta text-ink-muted">Loading…</p>
        )}
      </section>
    );
  }

  const who = joinedPeople(view.joinedCount);
  // The server's own label while off; nothing is made up here when it sends none.
  const status = view.enabled
    ? `${view.joinedCount} of ${view.peopleCount} ${view.peopleCount === 1 ? 'person' : 'people'} ${view.joinedCount === 1 ? 'has' : 'have'} joined`
    : view.offSinceLabel;

  return (
    <section aria-label="Corrections" data-testid="corrections-section" className="grid gap-4">
      <header className="flex items-start justify-between gap-4">
        <div className="grid gap-1">
          <h2 className="text-lg font-bold text-ink">Corrections</h2>
          <p className="text-meta text-ink-muted">
            Words changed by the {view.joinedCount === 0 ? 'people who joined' : who} “Help improve
            transcription”. It stays on this server unless you export it.
          </p>
        </div>
        {view.enabled && (
          <select
            aria-label="Period"
            disabled={busy}
            className="field"
            value={days}
            onChange={(e) => setDays(Number(e.target.value))}
          >
            {RANGES.map((r) => (
              <option key={r.days} value={r.days}>
                {r.label}
              </option>
            ))}
          </select>
        )}
      </header>

      <div className="panel flex items-start justify-between gap-4 p-4">
        <span className="grid gap-0.5">
          <b id="corrections-switch-label" className="text-ink">
            People on this server can join
          </b>
          {status && (
            <span id="corrections-switch-status" className="text-meta text-ink-muted">
              {status}
            </span>
          )}
        </span>
        <button
          type="button"
          role="switch"
          aria-checked={view.enabled}
          aria-labelledby="corrections-switch-label"
          aria-describedby={status ? 'corrections-switch-status' : undefined}
          disabled={busy}
          onClick={() => (view.enabled ? setAsking(true) : void setEnabled(true))}
          className={`relative mt-1 h-6 w-11 shrink-0 rounded-full transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-panel after:transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-signal disabled:cursor-not-allowed disabled:opacity-60 ${
            view.enabled ? 'bg-ok after:translate-x-5' : 'bg-edge-strong'
          }`}
        />
      </div>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      {loadError && (
        <p role="alert" className="text-meta text-danger">
          {loadError}
        </p>
      )}

      {!view.enabled ? (
        <Notice title="Joining is off for this server">
          {`Nobody can correct words, and nobody sees Help improve transcription.${
            view.joinedCount > 0
              ? ` The ${who} ${view.joinedCount === 1 ? 'counts' : 'count'} again if you turn it back on.`
              : ''
          }`}
        </Notice>
      ) : view.joinedCount === 0 ? (
        <Notice title="Nobody has joined yet">
          People join in their own Settings, under “Improve transcription”, or while setting up the
          phone app. Their corrections show up here.
        </Notice>
      ) : view.totals.total === 0 ? (
        <Notice title="No corrections yet">
          {`${people(view.joinedCount)} ${view.joinedCount === 1 ? 'has' : 'have'} joined. When they fix a word in a transcript, it shows up here.`}
        </Notice>
      ) : (
        <>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <Tile
              title="Speech model misheard"
              count={view.totals.misheard}
              label={view.totals.misheardLabel}
            />
            <Tile
              title="Clean-up broke a good word"
              count={view.totals.cleanup}
              label={view.totals.cleanupLabel}
            />
            <Tile
              title="Only punctuation or capitals"
              count={view.totals.formatting}
              label={view.totals.formattingLabel}
            />
            <Tile
              title="Line mostly rewritten"
              count={view.totals.rewrite}
              label={view.totals.rewriteLabel}
            />
          </div>
          {view.words.length > 0 && (
            <CorrectionsWords words={view.words} total={view.wordsTotal} onAdd={setAdding} />
          )}
          <CorrectionsTables view={view} />
        </>
      )}
      {view.export && view.export.lines > 0 && (
        <ExportPanel
          summaryLabel={view.export.summaryLabel}
          days={days}
          onDownload={() => setReload((n) => n + 1)}
        />
      )}

      {asking && (
        <Dialog
          title="Turn off for everyone on this server?"
          role="alertdialog"
          onClose={() => !busy && setAsking(false)}
        >
          {view.joinedCount > 0 && (
            <p className="text-ink">
              The {who} can no longer correct words. Words they already corrected stay corrected.
            </p>
          )}
          <p className="text-ink">
            Their corrections are kept, but this page and the export stop showing them. If you turn
            it back on, they count again.
          </p>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              className="btn-ghost"
              data-autofocus
              onClick={() => setAsking(false)}
            >
              Keep it on
            </button>
            <button
              type="button"
              className="btn-signal"
              disabled={busy}
              onClick={() => void setEnabled(false)}
            >
              Turn off
            </button>
          </div>
        </Dialog>
      )}
      {adding && (
        <TermForm
          title="Add to server vocabulary"
          prefill={{ writeAs: adding.writeAs, heardAs: adding.heardAs.map((h) => h.text) }}
          save={addWord}
          onClose={() => setAdding(null)}
        />
      )}
    </section>
  );
}
