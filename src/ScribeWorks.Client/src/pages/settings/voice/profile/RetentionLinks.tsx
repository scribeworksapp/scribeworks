import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';
import { LawLink } from '../LawLink';

// The line none, needs_remake and needs_consent end with: how long it is kept, the law page and the server's own
// policy. Ready ends with the dated ExpiryLine instead.
export function RetentionLinks({ page }: { page: VoiceProfilePage }) {
  return (
    <p
      data-testid="retention-links"
      className="flex flex-wrap items-center gap-x-1.5 gap-y-1 border-t border-edge pt-4 text-meta text-ink-muted"
    >
      <span>{page.retentionLabel}</span>
      <span aria-hidden="true">·</span>
      <LawLink href={page.consent.lawUrl} icon />
      {page.consent.policyUrl !== null && (
        <>
          <span aria-hidden="true">·</span>
          <a
            href={page.consent.policyUrl}
            target="_blank"
            rel="noreferrer"
            className="font-semibold text-signal-text"
          >
            This server's retention policy
          </a>
        </>
      )}
    </p>
  );
}
