import type { VoiceProfilePage } from '../../../../api/voiceProfileTypes';

// The line every state but off ends with: how long it is kept, the law page and the server's own policy.
export function RetentionLinks({ page }: { page: VoiceProfilePage }) {
  return (
    <p
      data-testid="retention-links"
      className="flex flex-wrap gap-x-3 gap-y-1 text-meta text-ink-muted"
    >
      <span>{page.retentionLabel}</span>
      <a
        href={page.consent.lawUrl}
        target="_blank"
        rel="noreferrer"
        className="font-bold text-signal-text"
      >
        Voice profiles and the law
      </a>
      {page.consent.policyUrl !== null && (
        <a
          href={page.consent.policyUrl}
          target="_blank"
          rel="noreferrer"
          className="font-bold text-signal-text"
        >
          This server's retention policy
        </a>
      )}
    </p>
  );
}
