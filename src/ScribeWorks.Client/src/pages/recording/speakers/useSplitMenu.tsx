import { useCallback, useRef, useState, type ReactNode } from 'react';
import type { TranscriptSegment } from '../../../api/recordingsTypes';
import { useSpeakerActions } from './SpeakerActions';
import { SplitLineMenu } from './SplitLineMenu';
import { useLineGestures, type LineHandlers, type OpenVia } from './useLineGestures';
import { caretOffsetAtPoint, caretOffsetInSelection, wordStartAt } from './wordAt';

type Opened = {
  id: number;
  segment: TranscriptSegment;
  via: OpenVia;
  at: { x: number; y: number };
  splitAt: number | null;
  lineElement: HTMLElement | null;
};

// A press that must not also click the line's seek button.
type LineHandlersWithClick = LineHandlers & { onClick: (e: React.MouseEvent<HTMLElement>) => void };

const noMenu: LineHandlersWithClick = {
  onContextMenu: () => undefined,
  onKeyDown: () => undefined,
  onPointerDown: () => undefined,
  onPointerUp: () => undefined,
  onPointerCancel: () => undefined,
  onPointerLeave: () => undefined,
  onClick: () => undefined,
};

// lineProps(segment) goes on each line's text element; menu is rendered once. Only a recording whose speakers are found
// gets the menu; any other keeps the browser's own.
export function useSplitMenu(): {
  lineProps: (segment: TranscriptSegment) => LineHandlersWithClick;
  menu: ReactNode;
} {
  const { recording } = useSpeakerActions();
  const [opened, setOpened] = useState<Opened | null>(null);
  const line = useRef<HTMLElement | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  // Set when a long press opened the menu, so the lift of the finger doesn't also play the line.
  const longPressed = useRef(false);
  const serial = useRef(0);
  const openId = useRef<number | null>(null);

  const gestures = useLineGestures((segment, via, at) => {
    const element = line.current;
    const caret =
      element === null
        ? null
        : via === 'key'
          ? caretOffsetInSelection(element)
          : caretOffsetAtPoint(element, at.x, at.y);
    if (via === 'longpress') longPressed.current = true;
    opener.current = element;
    openId.current = ++serial.current;
    setOpened({
      id: openId.current,
      segment,
      via,
      at,
      splitAt: caret === null ? null : wordStartAt(segment.text, caret),
      lineElement: element,
    });
  });

  // A menu that finishes sending after another one opened must not close the newer one or take its focus.
  const close = useCallback((id: number) => {
    if (openId.current !== id) return;
    openId.current = null;
    setOpened(null);
    opener.current?.focus();
  }, []);

  const lineProps = (segment: TranscriptSegment): LineHandlersWithClick => {
    if (recording.speakers.state !== 'done') return noMenu;
    const base = gestures(segment);
    return {
      ...base,
      onContextMenu: (e) => {
        line.current = e.currentTarget;
        // A touch long press can raise a context menu too; the long press already opened ours.
        if (longPressed.current) e.preventDefault();
        else base.onContextMenu(e);
      },
      onKeyDown: (e) => {
        line.current = e.currentTarget;
        base.onKeyDown(e);
      },
      onPointerDown: (e) => {
        line.current = e.currentTarget;
        longPressed.current = false;
        base.onPointerDown(e);
      },
      onClick: (e) => {
        if (!longPressed.current) return;
        longPressed.current = false;
        e.preventDefault();
        e.stopPropagation();
      },
    };
  };

  const menu = opened && (
    <SplitLineMenu key={opened.id} {...opened} onClose={() => close(opened.id)} />
  );
  return { lineProps, menu };
}
