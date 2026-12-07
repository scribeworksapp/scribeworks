import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { SpeakerRow } from '../../../core/speakers/SpeakersApi';
import type { SummaryCard, SummaryItem } from '../../../core/summary/types';
import { fonts, Icon, useTheme } from '../../../theme';
import { SummaryProgress } from './SummaryProgress';

const running = new Set(['queued', 'detecting', 'summarising', 'combining']);

// True when the card has a summary to read, so the screen opens on this tab.
export function hasSummaryToRead(card: SummaryCard | null): boolean {
  return card !== null && (card.state === 'ready' || running.has(card.state));
}

// P10: the same sections as the web, in the same order. Read only: editing is on the web (D7).
export function SummaryTab({
  serverId,
  card,
  loading,
  onSeek,
  readOnly = false,
}: {
  serverId: string | undefined;
  card: SummaryCard | null;
  loading: boolean;
  onSeek: (atMs: number) => void;
  // The screen's speaker rows, for the owner chips; nothing renders them yet.
  speakers?: SpeakerRow[];
  // A viewer of a shared recording: a lock and "Read only" after the template line (P15).
  readOnly?: boolean;
}) {
  const { colors } = useTheme();
  const muted = [styles.body, { color: colors.inkMuted }];

  let content;
  if (!serverId) {
    content = <Text style={muted}>Not uploaded yet</Text>;
  } else if (!card) {
    content = loading ? <Text style={muted}>Loading the summary…</Text> : null;
  } else if (running.has(card.state)) {
    content = <SummaryProgress card={card} />;
  } else if (card.state === 'ready') {
    content = (
      <View style={styles.sections}>
        <View style={styles.head}>
          <Text style={[styles.template, { color: colors.ink }]}>
            {card.template?.label ?? 'Summary'}
          </Text>
          <Text style={[styles.made, { color: colors.inkMuted }]}>
            {[card.editedLabel, card.madeLabel].filter(Boolean).join(' · ')}
          </Text>
          {readOnly && (
            <View style={styles.readOnly} testID="summary-read-only">
              <Icon name="lock" color={colors.inkMuted} size={16} />
              <Text style={[styles.made, { color: colors.inkMuted }]}>Read only</Text>
            </View>
          )}
        </View>
        {card.regenerating && <Text style={muted}>{card.regenerating}</Text>}
        {card.notSure && <Text style={muted}>{card.notSure.message}</Text>}
        {card.overview && (
          <Text style={[styles.overview, { color: colors.ink }]}>{card.overview}</Text>
        )}
        {card.sections
          .filter((s) => s.items.length > 0)
          .map((section) => (
            <View key={section.heading} style={styles.section}>
              <Text style={[styles.heading, { color: colors.ink }]}>{section.heading}</Text>
              {section.items.map((item, i) => (
                <ItemRow key={i} item={item} onSeek={onSeek} />
              ))}
            </View>
          ))}
        <Text style={muted}>
          To edit the summary or change its template, open the recording on the web.
        </Text>
      </View>
    );
  } else {
    content = (
      <View style={styles.sections}>
        <Text style={[styles.template, { color: colors.ink }]}>{card.stateLabel}</Text>
        {(card.error ?? card.stateDetail) && (
          <Text style={muted}>{card.error ?? card.stateDetail}</Text>
        )}
      </View>
    );
  }

  return (
    <ScrollView testID="summary-tab" contentContainerStyle={styles.scroll}>
      {content}
    </ScrollView>
  );
}

function ItemRow({ item, onSeek }: { item: SummaryItem; onSeek: (atMs: number) => void }) {
  const { colors } = useTheme();
  const atMs = item.atMs;
  return (
    <View style={styles.item}>
      <Text style={[styles.itemText, { color: colors.ink }]}>
        {item.text}
        {item.owner ? <Text style={{ color: colors.inkMuted }}>{` ${item.owner}`}</Text> : null}
        {item.noOwnerSaid ? <Text style={{ color: colors.inkMuted }}> No owner said</Text> : null}
      </Text>
      {atMs !== null && item.atLabel && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Play from ${item.atLabel}`}
          onPress={() => onSeek(atMs)}
          hitSlop={8}
        >
          <Text style={[styles.time, { color: colors.signalText }]}>{item.atLabel}</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  scroll: { paddingBottom: 24 },
  sections: { gap: 14 },
  head: { gap: 2 },
  template: { fontSize: 18, lineHeight: 24, fontFamily: fonts.bold },
  readOnly: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  made: { fontSize: 14, lineHeight: 18, fontFamily: fonts.regular },
  overview: { fontSize: 18, lineHeight: 26, fontFamily: fonts.regular },
  section: { gap: 8 },
  heading: { fontSize: 18, lineHeight: 24, fontFamily: fonts.bold },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: 12 },
  itemText: { flex: 1, fontSize: 17, lineHeight: 24, fontFamily: fonts.regular },
  time: { fontSize: 15, lineHeight: 24, fontFamily: fonts.semibold },
  body: { fontSize: 16, lineHeight: 22, fontFamily: fonts.regular },
});
