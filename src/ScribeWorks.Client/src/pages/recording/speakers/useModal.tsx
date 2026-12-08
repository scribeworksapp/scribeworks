import { useEffect, useRef, type RefObject } from 'react';

const focusable =
  'button:not([disabled]), input:not([disabled]), select:not([disabled]), [href], [tabindex]:not([tabindex="-1"])';

// A modal's keyboard behaviour: focus moves in on open (to the first match of `first`, else the first control), Tab stays
// inside wherever focus is (for a modal), Escape closes, and focus goes back to what opened it.
export function useModal(
  dialog: RefObject<HTMLElement | null>,
  onClose: () => void,
  first = 'input, button',
  // Tab stays inside (trap), and a press outside closes (outside).
  { trap = true, outside = false }: { trap?: boolean; outside?: boolean } = {},
) {
  const close = useRef(onClose);
  useEffect(() => {
    close.current = onClose;
  });

  useEffect(() => {
    const opener = document.activeElement;
    const element = dialog.current;
    element?.querySelector<HTMLElement>(first)?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        // An inner popup (a listbox) with focus closes itself first; its own handler takes this key.
        if (document.activeElement?.closest('[data-escape-closes-inner]')) return;
        event.stopPropagation();
        close.current();
        return;
      }
      if (!trap || event.key !== 'Tab' || !element) return;
      const items = Array.from(element.querySelectorAll<HTMLElement>(focusable));
      if (items.length === 0) return;
      const head = items[0];
      const tail = items[items.length - 1];
      const active = document.activeElement;
      if (!element.contains(active)) {
        event.preventDefault();
        (event.shiftKey ? tail : head).focus();
      } else if (event.shiftKey && active === head) {
        event.preventDefault();
        tail.focus();
      } else if (!event.shiftKey && active === tail) {
        event.preventDefault();
        head.focus();
      }
    };
    const onPress = (event: PointerEvent) => {
      if (!element?.contains(event.target as Node)) close.current();
    };
    document.addEventListener('keydown', onKey, true);
    if (outside) document.addEventListener('pointerdown', onPress, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      document.removeEventListener('pointerdown', onPress, true);
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [dialog, first, trap, outside]);
}

// The dim layer behind a modal; a press on it closes the modal.
export function Backdrop({ onClose }: { onClose: () => void }) {
  return (
    <div
      aria-hidden="true"
      data-modal-backdrop=""
      className="fixed inset-0 z-40 bg-black/30"
      onClick={onClose}
    />
  );
}
