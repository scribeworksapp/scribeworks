import { LockIcon } from '../../../components/icons';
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
  const sentTo = (
    <>
      the transcript text, its timestamps and the recording's title to{' '}
      <span className="font-mono font-bold">{privacy.url}</span>
    </>
  );
  return (
    <section
      aria-label="Where transcripts go"
      data-testid="summary-privacy"
      className="grid gap-2 rounded-panel bg-info-soft p-4 text-ink"
    >
      <h3 className="flex items-center gap-2 font-bold text-info">
        <LockIcon size={18} />
        <span>
          {isAdmin ? 'What leaves this server: transcripts go to ' : 'Your transcripts go to '}
          {privacy.host}
        </span>
      </h3>
      <ul className="ml-6 grid list-disc gap-1 text-meta">
        {isAdmin ? (
          <>
            <li>For each summary, ScribeWorks sends {sentTo}. Audio is never sent.</li>
            <li>
              To keep everything on your own network, point this at Ollama or llama.cpp on a machine
              you run.
            </li>
            <li>Everyone on this server sees this note in their Settings › Summaries.</li>
          </>
        ) : (
          <>
            <li>
              Summaries on this server are made by{' '}
              <span className="font-mono">{privacy.model}</span> through {privacy.host}.
            </li>
            <li>Your transcript text and titles are sent there. Audio is never sent.</li>
            <li>{privacy.adminName}, your admin, chose this. Ask them if you need it changed.</li>
          </>
        )}
      </ul>
    </section>
  );
}
