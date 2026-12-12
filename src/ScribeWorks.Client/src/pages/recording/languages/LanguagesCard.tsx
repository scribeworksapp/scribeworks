import type { RecordingLanguages } from '../../../api/recordingsTypes';

// The languages that were on while recording, as the server describes them (K6): a bar of the spans, then who was
// heard and which language the summary is in. Nothing is worked out here.
export function LanguagesCard({
  languages,
  durationMs,
}: {
  languages: RecordingLanguages;
  durationMs: number;
}) {
  const { spans } = languages;
  const total = Math.max(durationMs, 1);
  return (
    <section aria-label="Languages" className="panel p-4">
      <h2 className="text-xs font-bold tracking-widest text-ink-muted uppercase">Languages</h2>
      {spans.length > 1 ? (
        <ol data-testid="language-spans" className="mt-3 flex gap-px">
          {spans.map((span, i) => {
            const end = spans[i + 1]?.fromMs ?? durationMs;
            const share = Math.max(end - span.fromMs, 0) / total;
            return (
              <li
                key={span.fromMs}
                title={span.label}
                style={{ flex: `${Math.max(share, 0.01)} 1 0` }}
                className="min-w-[3.25rem] grid gap-1"
              >
                <span
                  className={`truncate rounded-sm px-2 py-1 text-xs font-bold ${i === 0 ? 'bg-info-soft text-info' : 'bg-ok-soft text-ok'}`}
                >
                  {span.shortLabel}
                </span>
                <span className="truncate font-mono text-meta text-ink-muted">
                  {span.timeLabel}
                </span>
              </li>
            );
          })}
        </ol>
      ) : (
        <p className="mt-3 text-sm text-ink">{spans[0]?.label ?? languages.label}</p>
      )}
      <p className="mt-3 text-sm text-ink">
        {languages.heardLabel && <span>{languages.heardLabel}. </span>}
        <span>The summary is in {languages.mainLabel}.</span>
      </p>
    </section>
  );
}
