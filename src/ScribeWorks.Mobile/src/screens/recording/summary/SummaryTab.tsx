import { ScrollView, StyleSheet, Text, View } from 'react-native';
import type { SpeakerRow } from '../../../core/speakers/SpeakersApi';
import type { SummaryCard, SummaryItem } from '../../../core/summary/types';
import { chromeText, fonts, Icon, mono, space, Tappable, type, useTheme } from '../../../theme';
import { SpeakerAvatar } from '../speakers/SpeakerAvatar';
import { SummaryProgress } from './SummaryProgress';
import { TagRow } from './TagRow';

const running = new Set(['queued', 'waiting', 'detecting', 'summarising', 'combining']);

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
  speakers,
  readOnly = false,
}: {
  serverId: string | undefined;
  card: SummaryCard | null;
  loading: boolean;
  onSeek: (atMs: number) => void;
  // The screen's speaker rows, for the owner chips (an item's ownerSpeakerId picks the row).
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
    const made = [card.editedLabel, card.madeLabel].filter(Boolean).join(' · ');
    content = (
      <View style={styles.sections}>
        {readOnly && (
          <View style={styles.head}>
            <Text style={[styles.made, { color: colors.inkMuted }]}>{made}</Text>
            <View style={styles.readOnly} testID="summary-read-only">
              <Icon name="lock" color={colors.inkMuted} size={16} />
              <Text style={[styles.made, { color: colors.inkMuted }]}>Read only</Text>
            </View>
          </View>
        )}
        {card.regenerating && <Text style={muted}>{card.regenerating}</Text>}
        {card.notSure && <Text style={muted}>{card.notSure.message}</Text>}
        {card.overview && (
          <Text style={[styles.overview, { color: colors.ink }]}>{card.overview}</Text>
        )}
        {card.sections
          .filter((s) => s.items.length > 0)
          .map((section) => (
            <View key={section.heading} style={styles.section}>
              <Text accessibilityRole="header" style={[styles.heading, { color: colors.inkMuted }]}>
                {section.heading}
              </Text>
              {section.items.map((item, i) => (
                <ItemRow key={i} item={item} speakers={speakers} onSeek={onSeek} />
              ))}
            </View>
          ))}
        {/* P4d: when it was made and where to change it, on one meta line at the end. */}
        {!readOnly && (
          <Text style={[type.meta, { color: colors.inkMuted }]} testID="summary-footer">
            {made
              ? `${made} · edit or change the template on the web`
              : 'Edit or change the template on the web'}
          </Text>
        )}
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
      <TagRow tags={card?.tags} />
      {content}
    </ScrollView>
  );
}

function ItemRow({
  item,
  speakers,
  onSeek,
}: {
  item: SummaryItem;
  speakers: SpeakerRow[] | undefined;
  onSeek: (atMs: number) => void;
}) {
  const { colors } = useTheme();
  const atMs = item.atMs;
  const ownerRow = item.ownerSpeakerId
    ? speakers?.find((s) => s.id === item.ownerSpeakerId)
    : undefined;
  const timeLink = atMs !== null && item.atLabel && (
    <Tappable
      shape="row"
      accessibilityRole="button"
      accessibilityLabel={`Play from ${item.atLabel}`}
      onPress={() => onSeek(atMs)}
      hitSlop={8}
    >
      <Text style={[styles.time, { color: colors.signalText }]} {...chromeText}>
        {item.atLabel}
      </Text>
    </Tappable>
  );
  return (
    <View style={styles.item}>
      <View style={styles.itemBody}>
        <Text style={[styles.itemText, { color: colors.ink }]}>
          {item.text}
          {!ownerRow && item.owner ? (
            <Text style={{ color: colors.inkMuted }}>{` ${item.owner}`}</Text>
          ) : null}
          {item.noOwnerSaid ? <Text style={{ color: colors.inkMuted }}> No owner said</Text> : null}
        </Text>
        {ownerRow && (
          <View style={styles.ownerRow}>
            <View
              style={[styles.ownerChip, { borderColor: colors.edgeStrong }]}
              testID="summary-owner-chip"
              accessible
              accessibilityLabel={`Owner: ${ownerRow.label}`}
            >
              <SpeakerAvatar row={ownerRow} size={22} />
              <Text {...chromeText} style={[styles.ownerName, { color: colors.ink }]}>
                {ownerRow.label}
              </Text>
            </View>
            {timeLink}
          </View>
        )}
      </View>
      {!ownerRow && timeLink}
    </View>
  );
}

// Sizes from P4d: the overview at transcript size, items at body size, 11-point caps headings.
const styles = StyleSheet.create({
  scroll: { paddingTop: space.m, paddingBottom: space.xl },
  sections: { gap: space.m },
  head: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s },
  template: { ...type.title },
  readOnly: { flexDirection: 'row', alignItems: 'center', gap: space.xs, marginLeft: 'auto' },
  made: { ...type.small },
  overview: { ...type.transcript },
  section: { gap: space.s },
  heading: { ...type.caption, letterSpacing: 1, textTransform: 'uppercase' },
  item: { flexDirection: 'row', alignItems: 'flex-start', gap: space.m },
  itemBody: { flex: 1, gap: space.xs, alignItems: 'flex-start' },
  ownerChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.xs,
    borderWidth: 1,
    borderRadius: 14,
    paddingVertical: 2,
    paddingLeft: 2,
    paddingRight: space.s,
  },
  ownerRow: { flexDirection: 'row', alignItems: 'center', gap: space.m },
  ownerName: { ...type.small, fontFamily: fonts.bold },
  itemText: { ...type.body, alignSelf: 'stretch' },
  time: { ...type.small, fontFamily: mono },
  body: { ...type.body },
});
