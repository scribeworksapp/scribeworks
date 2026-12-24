import { StyleSheet, Text, View } from 'react-native';
import type { VoiceProfilePlace } from '../../../core/voice/types';
import { chromeText, radius, space, type, useTheme } from '../../../theme';

interface Line {
  key: string;
  title: string;
  detail: string;
  stateLabel: string;
  hasIt: boolean;
}

// This phone first, then the server, then the other phones, as the server listed them.
function lines(places: VoiceProfilePlace[], serverName: string): Line[] {
  const line = (place: VoiceProfilePlace, i: number): Line => {
    const key = `${place.kind}-${place.name}-${i}`;
    const { stateLabel } = place;
    // The contract carries no place state, so the colour follows the "Has it" label, as on the web.
    const hasIt = stateLabel === 'Has it';
    if (place.kind === 'server') {
      // What the server says about its copy (S7's "not used until you sign") takes its address's place.
      return {
        key,
        title: 'This server',
        detail: place.detailLabel || serverName,
        stateLabel,
        hasIt,
      };
    }
    if (place.kind === 'phone' && place.current) {
      const detail = [place.name, place.syncedLabel].filter(Boolean).join(' · ');
      return { key, title: 'This phone', detail, stateLabel, hasIt };
    }
    return { key, title: place.name, detail: place.syncedLabel ?? '', stateLabel, hasIt };
  };
  const rank = (p: VoiceProfilePlace) => (p.current ? 0 : p.kind === 'server' ? 1 : 2);
  return places
    .map((place, i) => ({ place, i }))
    .sort((a, b) => rank(a.place) - rank(b.place) || a.i - b.i)
    .map(({ place, i }) => line(place, i));
}

// P5's "Where it is": each place with the server's own state words as a pill.
export function WhereItIs({
  places,
  serverName,
}: {
  places: VoiceProfilePlace[];
  serverName: string;
}) {
  const { colors } = useTheme();
  return (
    <View style={[styles.box, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
      {lines(places, serverName).map((l, i, all) => (
        <View
          key={l.key}
          style={[
            styles.line,
            i < all.length - 1 && { borderColor: colors.edge, ...styles.divider },
          ]}
        >
          <View style={styles.grow}>
            <Text style={[type.body, { color: colors.ink }]}>{l.title}</Text>
            {l.detail ? (
              <Text style={[type.small, { color: colors.inkMuted }]}>{l.detail}</Text>
            ) : null}
          </View>
          <View
            style={[styles.pill, { backgroundColor: l.hasIt ? colors.okSoft : colors.waitSoft }]}
          >
            <Text
              {...chromeText}
              style={[type.caption, { color: l.hasIt ? colors.ok : colors.wait }]}
            >
              {l.stateLabel}
            </Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.l,
    paddingVertical: space.s,
    gap: space.m,
  },
  divider: { borderBottomWidth: 1 },
  grow: { flex: 1 },
  pill: {
    borderRadius: radius.pill,
    paddingHorizontal: space.s,
    paddingVertical: space.xs,
    flexShrink: 0,
  },
});
