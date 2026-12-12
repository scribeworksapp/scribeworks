import { Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, type ComponentRef, type MutableRefObject, type ReactNode } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { GroupScrollProvider, useGroupScroll } from '../../settings/SettingsAnchor';
import { findGroup, settingsSections, useVisibleSections } from '../../settings/registry';
import { SectionHeader, space, useTheme } from '../../theme';
import { screenTestIds } from '../screenTestIds';

// Scrolls to the `?row=` row once its anchor has reported a position. Anchors measure after they lay out, and a section
// may draw its rows late, so the screen calls `attemptRef` whenever the content's size changes (and once on arrival)
// until the row is found.
function ScrollToRow({
  rowId,
  attemptRef,
}: {
  rowId: string | undefined;
  attemptRef: MutableRefObject<(() => void) | null>;
}) {
  const scroll = useGroupScroll();
  const done = useRef<string | null>(null);
  attemptRef.current = () => {
    if (!scroll || !rowId || done.current === rowId) return;
    if (scroll.scrollToRow(rowId)) done.current = rowId;
  };
  return null;
}

// Runs `attempt` after the anchors' measurements have come back, and once more a moment later for slow sections.
function deferAttempt(attempt: (() => void) | null, timers: MutableRefObject<NodeJS.Timeout[]>) {
  if (!attempt) return;
  timers.current.push(setTimeout(attempt, 0), setTimeout(attempt, 150));
}

// One Settings group on its own screen: each visible section under its header, in registry order.
export function GroupScreen() {
  const { group: groupId, row } = useLocalSearchParams<{ group?: string; row?: string }>();
  const { colors } = useTheme();
  const visible = useVisibleSections();
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const attemptRef = useRef<(() => void) | null>(null);
  const timers = useRef<NodeJS.Timeout[]>([]);
  useEffect(() => {
    deferAttempt(attemptRef.current, timers);
    const pending = timers.current;
    return () => pending.forEach(clearTimeout);
  }, [row, groupId]);
  const group = findGroup(groupId);
  if (!group) return null;
  return (
    <>
      <Stack.Screen options={{ title: group.title }} />
      <ScrollView
        ref={scrollRef}
        style={{ backgroundColor: colors.ground }}
        contentContainerStyle={styles.content}
        testID={screenTestIds.settingsGroup}
        onContentSizeChange={() => deferAttempt(attemptRef.current, timers)}
      >
        <GroupScrollProvider scrollTo={(y) => scrollRef.current?.scrollTo({ y, animated: false })}>
          {group.sections
            .filter((id) => visible.has(id))
            .map((id, index) => {
              const { Component, header } = settingsSections[id];
              return (
                <GroupSection key={id} header={header} first={index === 0}>
                  <Component />
                </GroupSection>
              );
            })}
          <ScrollToRow rowId={row} attemptRef={attemptRef} />
        </GroupScrollProvider>
      </ScrollView>
    </>
  );
}

// A header brings its own space above; a section without one needs a gap from the card before it.
function GroupSection({
  header,
  first,
  children,
}: {
  header: string | null;
  first: boolean;
  children: ReactNode;
}) {
  return (
    <>
      {header ? <SectionHeader label={header} /> : null}
      {!header && !first ? <View style={styles.gap} /> : null}
      {children}
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: space.edge, paddingBottom: space.xl },
  gap: { height: space.l },
});
