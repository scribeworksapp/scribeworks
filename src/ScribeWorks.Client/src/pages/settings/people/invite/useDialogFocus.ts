import { useEffect, useRef, type KeyboardEvent, type RefObject } from 'react';

const FOCUSABLE =
  'a[href],button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

// The SPA has no shared dialog primitive yet. This gives a modal dialog: focus moves in on open,
// Tab stays inside, Escape closes, focus returns to the opener on close, and when the focused
// control goes away or is disabled (Create links) focus falls back to the dialog itself.
export function useDialogFocus(open: boolean, onClose: () => void) {
  const dialog = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const node = dialog.current;
    node?.querySelector<HTMLElement>('[data-autofocus]')?.focus();

    const rescue = () => {
      const active = document.activeElement;
      if (!node || (active && node.contains(active) && !(active as HTMLButtonElement).disabled))
        return;
      node.focus();
    };
    const observer = new MutationObserver(() => queueMicrotask(rescue));
    if (node)
      observer.observe(node, {
        subtree: true,
        childList: true,
        attributes: true,
        attributeFilter: ['disabled'],
      });
    return () => {
      observer.disconnect();
      opener?.focus?.();
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, [open, onClose]);

  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key !== 'Tab' || !dialog.current) return;
    const items = Array.from(dialog.current.querySelectorAll<HTMLElement>(FOCUSABLE));
    if (items.length === 0) {
      event.preventDefault();
      return;
    }
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (event.shiftKey && (active === first || active === dialog.current)) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  };

  return { dialog: dialog as RefObject<HTMLDivElement>, onKeyDown };
}
