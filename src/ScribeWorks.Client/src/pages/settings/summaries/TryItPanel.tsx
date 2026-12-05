import { useState } from 'react';
import { ApiError } from '../../../api/client';
import { summaryTemplatesApi } from '../../../api/summaryTemplates';
import type {
  SaveTemplateRequest,
  TryRecording,
  TryResponse,
} from '../../../api/summaryTemplatesTypes';

// W15: runs the template as it is on the page, on one recording, without saving anything.
export function TryItPanel({
  template,
  recordings,
}: {
  template: SaveTemplateRequest;
  recordings: TryRecording[];
}) {
  const [recordingId, setRecordingId] = useState(recordings[0]?.id ?? '');
  const [result, setResult] = useState<TryResponse | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  async function run() {
    setRunning(true);
    setError(null);
    try {
      setResult(await summaryTemplatesApi.try({ template, recordingId }));
    } catch (e) {
      setResult(null);
      setError(e instanceof ApiError ? e.message : 'Could not run the template.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <aside
      aria-labelledby="try-it-title"
      data-testid="try-it"
      className="panel grid content-start gap-3 p-6"
    >
      <h2 id="try-it-title" className="text-lg font-bold text-ink">
        Try it
      </h2>
      <p className="text-meta text-ink-muted">
        Run this template on one of your recordings before saving. Nothing is saved to the
        recording.
      </p>
      {recordings.length === 0 ? (
        <p className="text-meta text-ink-muted">You have no recordings to try it on yet.</p>
      ) : (
        <>
          <select
            className="field"
            aria-label="Recording to try it on"
            value={recordingId}
            onChange={(e) => setRecordingId(e.target.value)}
          >
            {recordings.map((r) => (
              <option key={r.id} value={r.id}>
                {r.title} ({r.recordedLabel})
              </option>
            ))}
          </select>
          <button
            type="button"
            className="btn-ghost justify-self-start"
            disabled={running}
            onClick={() => void run()}
          >
            {running ? 'Trying…' : 'Try on this recording'}
          </button>
        </>
      )}
      {error && (
        <p role="alert" className="text-meta text-danger">
          {error}
        </p>
      )}
      {result && (
        <div data-testid="try-result" className="grid gap-3 border-t border-edge pt-3">
          {result.sections.map((section) => (
            <section key={section.heading} aria-label={section.heading} className="grid gap-1.5">
              <h3 className="text-meta uppercase tracking-wide text-ink-muted">
                {section.heading}
              </h3>
              <ul className="grid list-disc gap-1.5 pl-5">
                {section.items.map((item, i) => (
                  <li key={i} className="flex flex-wrap items-baseline gap-x-2">
                    <span>{item.text}</span>
                    {item.owner !== null && (
                      <span className="text-meta text-ink-dim">{item.owner}</span>
                    )}
                    {item.atLabel !== null && (
                      <span className="font-mono text-meta text-ink-muted">{item.atLabel}</span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
          <p className="text-meta text-ink-muted">
            {result.tookLabel} · {result.partsLabel}
          </p>
        </div>
      )}
    </aside>
  );
}
