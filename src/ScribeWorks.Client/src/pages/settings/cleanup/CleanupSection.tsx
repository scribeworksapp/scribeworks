import { useEffect, useState } from 'react';
import { ApiError } from '../../../api/client';
import { cleanupSettingsApi } from '../../../api/cleanupSettings';
import type {
  CleanupSettings,
  SaveCleanupSettingsRequest,
} from '../../../api/cleanupSettingsTypes';
import type { CleanupMode, CleanupOpenIn } from '../../../api/cleanupTypes';

const openInOptions: { id: CleanupOpenIn; label: string }[] = [
  { id: 'clean', label: 'Clean' },
  { id: 'raw', label: 'Raw' },
];

// Settings > Clean-up (W11). Each control saves on change; a failed save leaves the control where it was.
export function CleanupSection() {
  const [settings, setSettings] = useState<CleanupSettings | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    let live = true;
    cleanupSettingsApi
      .get()
      .then((view) => {
        if (live) setSettings(view);
      })
      .catch((e: unknown) => {
        if (live) setLoadError(e instanceof ApiError ? e.message : 'Could not load the settings.');
      });
    return () => {
      live = false;
    };
  }, []);

  async function save(change: SaveCleanupSettingsRequest) {
    if (!settings) return;
    const before = settings;
    setSaveError(null);
    setSaved(false);
    setSettings({ ...before, ...change });
    try {
      setSettings(await cleanupSettingsApi.save(change));
      setSaved(true);
    } catch (e) {
      setSettings(before);
      setSaveError(e instanceof ApiError ? e.message : 'Could not save.');
    }
  }

  if (loadError) {
    return (
      <section aria-label="Clean-up" data-testid="cleanup-section">
        <p role="alert" className="text-meta text-danger">
          {loadError}
        </p>
      </section>
    );
  }
  if (!settings) {
    return (
      <section aria-label="Clean-up" data-testid="cleanup-section">
        <p className="text-meta text-ink-muted">Loading clean-up…</p>
      </section>
    );
  }

  const { model } = settings;
  const notSetUp = model.state === 'notSetUp';

  return (
    <section aria-label="Clean-up" data-testid="cleanup-section" className="grid gap-4">
      <div className="panel grid gap-4 p-6">
        <h2 className="text-lg font-bold text-ink">Clean-up</h2>
        <label className="flex items-start justify-between gap-4">
          <span className="grid gap-0.5">
            <b className="text-ink">Clean up new recordings</b>
            <span className="text-meta text-ink-muted">
              Right after each upload. Off means you press &quot;Clean up&quot; on a recording when
              you want it.
            </span>
          </span>
          <input
            type="checkbox"
            role="switch"
            aria-label="Clean up new recordings"
            className="peer sr-only"
            checked={settings.autoCleanUp}
            onChange={(e) => void save({ autoCleanUp: e.target.checked })}
          />
          <span
            aria-hidden="true"
            className="relative mt-1 h-6 w-11 shrink-0 rounded-full bg-edge-strong transition-colors after:absolute after:top-0.5 after:left-0.5 after:size-5 after:rounded-full after:bg-panel after:transition-transform peer-checked:bg-ok peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-signal"
          />
        </label>
        <div className="flex items-start justify-between gap-4 border-t border-edge pt-4">
          <span className="grid gap-0.5">
            <b id="open-in-label" className="text-ink">
              Show first on a recording
            </b>
            <span className="text-meta text-ink-muted">The other one is always a click away.</span>
          </span>
          <div
            role="radiogroup"
            aria-labelledby="open-in-label"
            className="flex overflow-hidden rounded-lg border border-edge"
          >
            {openInOptions.map((o) => (
              <button
                key={o.id}
                type="button"
                role="radio"
                aria-checked={settings.openIn === o.id}
                onClick={() => void save({ openIn: o.id })}
                className={`px-3 py-1.5 text-sm font-bold ${
                  settings.openIn === o.id ? 'bg-ink text-panel' : 'text-ink-muted'
                }`}
              >
                {o.label}
              </button>
            ))}
          </div>
        </div>
        {saveError && (
          <p role="alert" className="text-meta text-danger">
            {saveError}
          </p>
        )}
        {saved && !saveError && (
          <p role="status" className="text-meta text-ink-muted">
            Saved
          </p>
        )}
      </div>

      <div className="panel grid gap-3 p-6" data-testid="cleanup-default-mode">
        <h2 className="text-lg font-bold text-ink">Default mode</h2>
        <p className="text-meta text-ink-muted">
          For new recordings. You can change it on any one recording, which cleans that one up
          again.
        </p>
        <div role="radiogroup" aria-label="Default mode" className="grid gap-3 md:grid-cols-3">
          {settings.modes.map((m) => {
            const on = settings.defaultMode === m.id;
            return (
              <label
                key={m.id}
                className={`grid content-start gap-2 rounded-xl border p-3 ${
                  on ? 'border-2 border-ink' : 'border-edge'
                }`}
              >
                <span className="flex items-center gap-2 font-bold text-ink">
                  <input
                    type="radio"
                    name="cleanup-default-mode"
                    checked={on}
                    onChange={() => void save({ defaultMode: m.id as CleanupMode })}
                  />
                  {m.label}
                </span>
                <span className="text-meta text-ink-muted">{m.description}</span>
                <span className="rounded-lg bg-page p-2 text-sm text-ink">{m.example}</span>
              </label>
            );
          })}
        </div>
        <p className="text-meta text-ink-muted">
          Raw, for comparison: <span className="font-mono">{settings.rawExample}</span>
        </p>
      </div>

      <div className="panel grid gap-3 p-6" data-testid="cleanup-model">
        <h2 className="text-lg font-bold text-ink">AI model</h2>
        <div className="flex items-start justify-between gap-4">
          <div className="grid gap-0.5">
            <b className="text-ink">
              {notSetUp ? 'No AI model is set up' : "Uses the server's AI model"}
            </b>
            <p className="text-meta text-ink-muted">
              {notSetUp ? (
                model.canEdit ? (
                  <>
                    Add one in{' '}
                    <a href="/settings/summaries" className="underline">
                      Settings › Summaries
                    </a>{' '}
                    and new recordings get cleaned up.
                  </>
                ) : (
                  'An admin needs to add an AI model before recordings can be cleaned up.'
                )
              ) : (
                <>
                  <span className="font-mono">{model.label}</span>
                  {model.address && (
                    <>
                      {' at '}
                      <span className="font-mono">{model.address}</span>
                    </>
                  )}
                  . An admin sets it in Settings › Summaries.
                </>
              )}
            </p>
          </div>
          {!notSetUp && (
            <span className="rounded-full bg-ok/10 px-2.5 py-0.5 text-meta font-bold text-ok">
              Working
            </span>
          )}
        </div>
        <p className="text-meta text-ink-muted">{settings.privacyNote}</p>
      </div>
    </section>
  );
}
