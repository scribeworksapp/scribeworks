import { LAW_PAGE, LawLink } from '../LawLink';

// W5 ends with one dated line. The server's label ends with the law page's name, which is the link here.
export function ExpiryLine({ label, lawUrl }: { label: string; lawUrl: string }) {
  return (
    <p className="border-t border-edge pt-4 text-meta text-ink-muted">
      {label.replace(LAW_PAGE, '')}
      <LawLink href={lawUrl} icon />
    </p>
  );
}
