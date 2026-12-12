import { FileIcon } from '../../../../components/icons';

const LAW_PAGE = 'Voice profiles and the law';

// W5 ends with one dated line. The server's label ends with the law page's name, which is the link here.
export function ExpiryLine({ label, lawUrl }: { label: string; lawUrl: string }) {
  return (
    <p className="border-t border-edge pt-4 text-meta text-ink-muted">
      {label.replace(LAW_PAGE, '')}
      <a
        href={lawUrl}
        target="_blank"
        rel="noreferrer"
        className="inline-flex items-center gap-1 align-bottom font-bold text-signal-text"
      >
        <FileIcon className="size-4" />
        {LAW_PAGE}
      </a>
    </p>
  );
}
