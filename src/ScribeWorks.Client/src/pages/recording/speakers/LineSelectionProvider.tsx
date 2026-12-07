import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { LineSelectionContext, type LineSelectionValue } from './LineSelection';
import { selectionRange } from './selectionRange';
import { useSpeakerActions } from './SpeakerActions';

// Holds which lines are ticked, for the checkboxes and the selection bar. Escape clears them.
export function LineSelectionProvider({ children }: { children: ReactNode }) {
  const { recording } = useSpeakerActions();
  // A viewer cannot change speakers (the server answers 404), so they get no tick boxes.
  const enabled = recording.speakers.state === 'done' && recording.access === 'owner';
  const [ticked, setTicked] = useState<Set<number>>(new Set());
  const [anchor, setAnchor] = useState<number | null>(null);
  const order = useMemo(() => recording.segments.map((s) => s.index), [recording.segments]);

  // Only lines that are still shown count, and none while speakers aren't done or for a viewer.
  const selected = useMemo(
    () => (enabled ? order.filter((index) => ticked.has(index)) : []),
    [enabled, order, ticked],
  );

  const clear = useCallback(() => {
    setTicked(new Set());
    setAnchor(null);
  }, []);

  const toggle = useCallback(
    (index: number, range: boolean) => {
      setTicked((current) => {
        const next = new Set(current);
        if (range && anchor !== null) {
          for (const i of selectionRange(order, anchor, index)) next.add(i);
        } else if (next.has(index)) next.delete(index);
        else next.add(index);
        return next;
      });
      if (!(range && anchor !== null)) setAnchor(index);
    },
    [anchor, order],
  );

  const hasSelection = selected.length > 0;
  useEffect(() => {
    if (!hasSelection) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') clear();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [hasSelection, clear]);

  const value = useMemo<LineSelectionValue>(
    () => ({
      enabled,
      selected,
      isSelected: (index) => selected.includes(index),
      toggle,
      clear,
    }),
    [enabled, selected, toggle, clear],
  );

  // While lines are ticked the fixed bar sits over the bottom of the window, so leave room for the last lines to scroll clear of it.
  return (
    <LineSelectionContext.Provider value={value}>
      <div className={hasSelection ? 'pb-28' : 'contents'}>{children}</div>
    </LineSelectionContext.Provider>
  );
}
