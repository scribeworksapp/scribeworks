import type { InvitesCreated } from '../../../../api/adminInvitesTypes';
import { CopyButton } from './CopyButton';
import { namePart, skippedText } from './inviteLines';

export function InviteLinks({ created }: { created: InvitesCreated }) {
  return (
    <section aria-label="Links to send" className="grid grid-cols-[minmax(0,1fr)] gap-3">
      <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
        Links to send
      </h3>
      <ul className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {created.links.map((link) => (
          <li key={link.inviteId} className="flex items-center gap-3">
            <p className="min-w-0 flex-1 truncate rounded-xl border border-edge-strong bg-panel px-4 py-3 font-mono text-sm text-ink">
              {namePart(link.email)} · {link.url}
            </p>
            <CopyButton text={link.url} label="Copy" name={`Copy link for ${link.email}`} />
          </li>
        ))}
      </ul>
      {created.skipped.length > 0 && (
        <ul aria-label="Skipped" className="grid gap-1">
          {created.skipped.map((skipped) => (
            <li key={skipped.email} className="text-meta text-ink-dim">
              <span aria-hidden="true">⚠ </span>
              {skippedText(skipped)}
            </li>
          ))}
        </ul>
      )}
      <p className="text-sm text-ink-muted">
        ScribeWorks doesn't send email. Send each person their link yourself. A link works once,
        only for that email, and expires in 7 days.
      </p>
    </section>
  );
}
