import {
  createContext,
  type ComponentRef,
  useCallback,
  useContext,
  useMemo,
  useRef,
  type ReactNode,
  type RefObject,
} from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';

type ViewHandle = ComponentRef<typeof View>;

// Settings rows report where they sit so a search result can open a group scrolled to its row (`?row=`).
// A group screen draws its sections inside <GroupScrollProvider>, which owns the content view the positions are
// measured against, and calls `scrollToRow` once the sections have laid out.

export interface GroupScroll {
  contentRef: RefObject<ViewHandle | null>;
  report(rowId: string, y: number): void;
  positionOf(rowId: string): number | undefined;
  scrollToRow(rowId: string): boolean;
}

const GroupScrollContext = createContext<GroupScroll | null>(null);

// The context value, for a group screen that wants to call `scrollToRow` itself.
export function useGroupScroll(): GroupScroll | null {
  return useContext(GroupScrollContext);
}

export function GroupScrollProvider({
  scrollTo,
  style,
  children,
}: {
  // Scrolls the group's scroll view to a y position in its content.
  scrollTo: (y: number) => void;
  style?: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const positions = useRef(new Map<string, number>());
  const contentRef = useRef<ViewHandle>(null);
  const scrollRef = useRef(scrollTo);
  scrollRef.current = scrollTo;
  const value = useMemo<GroupScroll>(
    () => ({
      contentRef,
      report: (rowId, y) => {
        positions.current.set(rowId, y);
      },
      positionOf: (rowId) => positions.current.get(rowId),
      scrollToRow: (rowId) => {
        const y = positions.current.get(rowId);
        if (y === undefined) return false;
        scrollRef.current(y);
        return true;
      },
    }),
    [],
  );
  return (
    <GroupScrollContext.Provider value={value}>
      <View ref={contentRef} collapsable={false} style={style}>
        {children}
      </View>
    </GroupScrollContext.Provider>
  );
}

// Scrolls the group to a row, or returns false when the row hasn't laid out (or isn't drawn).
export function useScrollToRow(rowId: string): () => boolean {
  const scroll = useContext(GroupScrollContext);
  return useCallback(() => scroll?.scrollToRow(rowId) ?? false, [scroll, rowId]);
}

// Wraps one row. It reports the row's y in the group's content, so `useScrollToRow(rowId)` can scroll there. Outside
// a group (the wizard, the search results) it only draws its child.
export function SettingsAnchor({ rowId, children }: { rowId: string; children: ReactNode }) {
  const scroll = useContext(GroupScrollContext);
  const ref = useRef<ViewHandle>(null);
  const onLayout = useCallback(() => {
    const content = scroll?.contentRef.current;
    if (!scroll || !content || !ref.current) return;
    ref.current.measureLayout(content, (_x, y) => scroll.report(rowId, y));
  }, [scroll, rowId]);
  return (
    <View ref={ref} collapsable={false} onLayout={onLayout}>
      {children}
    </View>
  );
}
