import { useEffect, useState, type RefObject } from 'react';

export type TextSelection = {
  text: string;
  // Viewport position of the selection's last line, where the toolbar sits under.
  top: number;
  left: number;
};

// Words only: runs of whitespace become one space and the ends are trimmed.
export function normalizeSelection(raw: string): string {
  return raw.replace(/\s+/g, ' ').trim();
}

// True when no text is selected, so a click is a plain click and not the end of a drag.
export function selectionIsCollapsed(): boolean {
  const sel = document.getSelection();
  return !sel || sel.isCollapsed;
}

// The text the person selected inside `containerRef`, or null when nothing is selected there. Escape, or a press
// anywhere outside the container and `keepRefs` (the toolbar itself), hides it until the next selection.
export function useTextSelection(
  containerRef: RefObject<HTMLElement | null>,
  keepRefs: RefObject<HTMLElement | null>[] = [],
): { selection: TextSelection | null; clear: () => void } {
  const [selection, setSelection] = useState<TextSelection | null>(null);

  useEffect(() => {
    function read() {
      const container = containerRef.current;
      const sel = document.getSelection();
      if (!container || !sel || sel.rangeCount === 0 || sel.isCollapsed) {
        setSelection(null);
        return;
      }
      const range = sel.getRangeAt(0);
      const text = normalizeSelection(sel.toString());
      if (text === '' || !container.contains(range.commonAncestorContainer)) {
        setSelection(null);
        return;
      }
      const rects = range.getClientRects();
      const last = rects.length > 0 ? rects[rects.length - 1] : range.getBoundingClientRect();
      setSelection({ text, top: last.bottom, left: last.left });
    }
    // Read once the gesture ends, so the toolbar doesn't flicker while the selection is still being dragged.
    const onMouseUp = () => setTimeout(read, 0);
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSelection(null);
      else if (e.shiftKey) read();
    };
    const onMouseDown = (e: MouseEvent) => {
      const target = e.target instanceof Node ? e.target : null;
      const inside = [containerRef, ...keepRefs].some((r) => target && r.current?.contains(target));
      if (!inside) setSelection(null);
    };
    document.addEventListener('mouseup', onMouseUp);
    document.addEventListener('keyup', onKeyUp);
    document.addEventListener('mousedown', onMouseDown);
    return () => {
      document.removeEventListener('mouseup', onMouseUp);
      document.removeEventListener('keyup', onKeyUp);
      document.removeEventListener('mousedown', onMouseDown);
    };
    // keepRefs is a fresh array each render but holds stable refs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [containerRef]);

  return { selection, clear: () => setSelection(null) };
}
