import { ExternalLinkIcon } from '../../../components/icons';
import { LawLink } from './LawLink';

// The two links under the consent words: the law page and this server's retention policy, when it has one.
export function ConsentLinks({ lawUrl, policyUrl }: { lawUrl: string; policyUrl: string | null }) {
  return (
    <p className="flex flex-wrap gap-x-4 gap-y-1 pt-1">
      <LawLink href={lawUrl} icon />
      {policyUrl && (
        <a
          className="inline-flex items-center gap-1 font-semibold text-signal-text"
          href={policyUrl}
          target="_blank"
          rel="noopener noreferrer"
        >
          <ExternalLinkIcon className="size-3.5" />
          This server&apos;s retention policy
        </a>
      )}
    </p>
  );
}
