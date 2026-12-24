import { BookIcon } from '../../../components/icons';

export const LAW_PAGE = 'Voice profiles and the law';

// The docs page on the law, linked by its name. With icon it stands on its own in a footer; without, it sits in a sentence.
export function LawLink({ href, icon = false }: { href: string; icon?: boolean }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`font-semibold text-signal-text ${icon ? 'inline-flex items-center gap-1 align-bottom' : ''}`}
    >
      {icon && <BookIcon className="size-3.5" />}
      {LAW_PAGE}
    </a>
  );
}
