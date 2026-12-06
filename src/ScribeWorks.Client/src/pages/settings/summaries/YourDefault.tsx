import { useState } from 'react';
import { summarySettingsApi } from '../../../api/summarySettings';
import type {
  SummarySettings,
  YourDefault as YourDefaultView,
} from '../../../api/summarySettingsTypes';
import { ApiError } from '../../../api/client';

// W16: this person's default, Detect or a fixed template. Each change is saved straight away.
export function YourDefault({
  value,
  onSaved,
}: {
  value: YourDefaultView;
  onSaved: (settings: SummarySettings) => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const fixed = value.mode === 'fixed';
  const chosen = value.templateId ?? value.templates[0]?.id ?? null;

  async function save(mode: 'detect' | 'fixed', templateId: string | null) {
    setError(null);
    try {
      onSaved(await summarySettingsApi.saveMine({ mode, templateId }));
    } catch (e) {
      setError(e instanceof ApiError ? e.message : 'Could not save.');
    }
  }

  return (
    <section
      aria-labelledby="your-summaries-title"
      data-testid="summary-your-default"
      className="panel grid gap-3 p-6"
    >
      <h2 id="your-summaries-title" className="text-lg font-bold text-ink">
        Your summaries
      </h2>
      <p className="text-meta text-ink-muted">
        Which template your new recordings get. You can change it on any recording afterwards, and
        changing this doesn't redo old summaries.
      </p>
      <fieldset className="grid gap-3">
        <legend className="sr-only">Your default template</legend>
        <label className="grid gap-1">
          <span className="flex items-center gap-2 font-bold text-ink">
            <input
              type="radio"
              name="summary-mode"
              checked={!fixed}
              onChange={() => void save('detect', null)}
            />
            Detect the type
          </span>
          <span className="pl-6 text-meta text-ink-muted">
            Reads the first 10% of each transcript (at least 3, at most 10 minutes) and picks the
            template that fits best. One extra short request per recording.
          </span>
        </label>
        {!fixed && (
          <div className="grid gap-1 pl-6" data-testid="summary-detect-list">
            <span className="text-meta text-ink-muted">
              Chooses from your templates and the server's that are in Detect:
            </span>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-meta">
              {value.templates.map((t) => (
                <li key={t.id} className={t.inDetect ? 'text-ink' : 'text-ink-faint'}>
                  {t.inDetect ? '✓ ' : ''}
                  {t.name}
                  {t.inDetect ? '' : ' (not in Detect)'}
                </li>
              ))}
            </ul>
            <span className="text-meta text-ink-muted">
              When it's under 60% sure, it uses General and says "Not sure" on the recording.
            </span>
          </div>
        )}
        <div className="grid gap-1">
          <label className="flex items-center gap-2 font-bold text-ink">
            <input
              type="radio"
              name="summary-mode"
              checked={fixed}
              onChange={() => void save('fixed', chosen)}
            />
            Always use
          </label>
          <select
            aria-label="Always use template"
            className="field ml-6 w-64"
            disabled={!fixed}
            value={chosen ?? ''}
            onChange={(e) => void save('fixed', e.target.value)}
          >
            {value.templates.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
          <span className="pl-6 text-meta text-ink-muted">
            Every new recording gets this template, with no detection step.
          </span>
        </div>
      </fieldset>
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
    </section>
  );
}
