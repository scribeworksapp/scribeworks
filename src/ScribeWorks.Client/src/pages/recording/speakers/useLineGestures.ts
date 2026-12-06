import { useEffect, useRef, type KeyboardEvent, type MouseEvent, type PointerEvent } from 'react';
import type { TranscriptSegment } from '../../../api/recordingsTypes';

export type OpenVia = 'contextmenu' | 'longpress' | 'key';

// The handlers TranscriptView spreads on a line's text element.
export type LineHandlers = {
  onContextMenu: (e: MouseEvent<HTMLElement>) => void;
  onKeyDown: (e: KeyboardEvent<HTMLElement>) => void;
  onPointerDown: (e: PointerEvent<HTMLElement>) => void;
  onPointerUp: () => void;
  onPointerCancel: () => void;
  onPointerLeave: () => void;
};

const longPressMs = 500;

// Right-click, a long press (touch or pen) and the context-menu key (or Shift+F10) all call open with the line's segment
// and where to put a menu.
export function useLineGestures(
  open: (segment: TranscriptSegment, via: OpenVia, at: { x: number; y: number }) => void,
): (segment: TranscriptSegment) => LineHandlers {
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const cancel = () => {
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => cancel, []);

  return (segment) => ({
    onContextMenu: (e) => {
      e.preventDefault();
      open(segment, 'contextmenu', { x: e.clientX, y: e.clientY });
    },
    onKeyDown: (e) => {
      if (e.key !== 'ContextMenu' && !(e.shiftKey && e.key === 'F10')) return;
      e.preventDefault();
      const box = e.currentTarget.getBoundingClientRect();
      open(segment, 'key', { x: box.left, y: box.bottom });
    },
    onPointerDown: (e) => {
      if (e.pointerType === 'mouse') return;
      cancel();
      const at = { x: e.clientX, y: e.clientY };
      timer.current = setTimeout(() => {
        timer.current = null;
        open(segment, 'longpress', at);
      }, longPressMs);
    },
    onPointerUp: cancel,
    onPointerCancel: cancel,
    onPointerLeave: cancel,
  });
}
