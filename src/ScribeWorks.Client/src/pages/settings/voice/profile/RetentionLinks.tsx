import { FileIcon } from '../../../../components/icons';
import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';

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
      <a
        href={page.consent.lawUrl}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 font-bold text-signal-text"
      >
        <FileIcon className="size-4" />
        Voice profiles and the law
      </a>
      {page.consent.policyUrl !== null && (
        <>
          <span aria-hidden="true">·</span>
          <a
            href={page.consent.policyUrl}
            target="_blank"
            rel="noreferrer"
            className="font-bold text-signal-text"
          >
            This server's retention policy
          </a>
        </>
      )}
    </p>
  );
}
