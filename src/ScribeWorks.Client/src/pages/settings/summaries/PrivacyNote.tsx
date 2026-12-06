import type { SummaryPrivacy } from '../../../api/summarySettingsTypes';

// W12/W13: where transcripts go, in plain words. Everyone on the server sees it.
export function PrivacyNote({ privacy, isAdmin }: { privacy: SummaryPrivacy; isAdmin: boolean }) {
  if (!privacy.isSetUp) {
    return (
      <section
        aria-label="Where transcripts go"
        data-testid="summary-privacy"
        className="panel grid gap-1 p-4"
      >
        <h3 className="font-bold text-ink">Summaries aren't set up on this server</h3>
        <p className="text-meta text-ink-muted">
          {isAdmin
            ? 'Add an endpoint above and every recording gets a summary.'
            : `${privacy.adminName ?? 'Your admin'}, your admin, can turn them on in Settings.`}
        </p>
      </section>
    );
  }
  return (
    <section
      aria-label="Where transcripts go"
      data-testid="summary-privacy"
      className="panel grid gap-1.5 p-4"
    >
      <h3 className="font-bold text-ink">
        {isAdmin ? 'What leaves this server: transcripts go to ' : 'Your transcripts go to '}
        {privacy.host}
      </h3>
      <p className="text-meta text-ink-muted">
        {isAdmin ? (
          <>
            For each summary, ScribeWorks sends the transcript text, its timestamps and the
            recording's title to <span className="font-mono">{privacy.url}</span>. Audio is never
            sent.
          </>
        ) : (
          <>
            Summaries on this server are made by <span className="font-mono">{privacy.model}</span>{' '}
            through {privacy.host}. Your transcript text and titles are sent there. Audio is never
            sent. {privacy.adminName}, your admin, chose this. Ask them if you need it changed.
          </>
        )}
      </p>
      {isAdmin && (
        <p className="text-meta text-ink-muted">
          To keep everything on your own network, point this at Ollama or llama.cpp on a machine you
          run. Everyone on this server sees this note in their Settings › Summaries.
        </p>
      )}
    </section>
  );
}
