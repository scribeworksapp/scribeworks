import { useEffect, useId, useRef, type ReactNode } from 'react';

type Props = {
  title: string;
  onClose: () => void;
  titleIcon?: ReactNode;
  // 'alertdialog' for a confirmation that needs an answer.
  role?: 'dialog' | 'alertdialog';
  className?: string;
  children: ReactNode;
};

const FOCUSABLE =
  'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])';

// A modal: focus is trapped inside, Escape and a click on the backdrop close it, the title labels it,
// and focus goes back to whatever opened it when it unmounts. Mount it to open it, unmount it to close it.
export function Dialog({
  title,
  onClose,
  titleIcon,
  role = 'dialog',
  className = '',
  children,
}: Props) {
  const titleId = useId();
  const panel = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  useEffect(() => {
    onCloseRef.current = onClose;
  });

  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const first = panel.current?.querySelector<HTMLElement>('[data-autofocus]');
    (first ?? panel.current)?.focus();
    return () => opener?.focus();
  }, []);

  // Keys are read on the document so they work wherever focus is, even after the focused control was removed.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const el = panel.current;
      if (!el) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        onCloseRef.current();
      } else if (e.key === 'Tab') {
        const items = Array.from(el.querySelectorAll<HTMLElement>(FOCUSABLE));
        if (items.length === 0) {
          e.preventDefault();
          el.focus();
          return;
        }
        const first = items[0];
        const last = items[items.length - 1];
        const at = document.activeElement;
        if (!at || !el.contains(at) || at === el) {
          e.preventDefault();
          (e.shiftKey ? last : first).focus();
        } else if (e.shiftKey && at === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && at === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        ref={panel}
        role={role}
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className={`panel grid max-h-full w-full max-w-lg gap-3 overflow-y-auto p-5 outline-none ${className}`}
      >
        <h2
          id={titleId}
          className={`text-lg font-semibold text-ink ${titleIcon ? 'flex items-center gap-2' : ''}`}
        >
          {titleIcon}
          {title}
        </h2>
        {children}
      </div>
    </div>
  );
}
