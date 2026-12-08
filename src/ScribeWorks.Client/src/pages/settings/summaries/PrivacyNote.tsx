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
            ? 'Add a provider in Settings › AI and every recording gets a summary.'
            : `${privacy.adminName ?? 'Your admin'}, your admin, can turn them on in Settings.`}
        </p>
      </section>
    );
  }
  return (
    <section
      aria-label="Where transcripts go"
      data-testid="summary-privacy"
      className="grid gap-2 rounded-panel bg-info-soft p-4 text-ink"
    >
      <h3 className="flex items-center gap-2 font-bold text-info">
        <LockIcon size={18} />
        <span>Where your transcripts go</span>
      </h3>
      <p className="text-meta">{privacy.note}</p>
      {!isAdmin && (
        <p className="text-meta">
          {privacy.adminName ?? 'Your admin'}, your admin, chose this. Ask them if you need it
          changed.
        </p>
      )}
    </section>
  );
}
