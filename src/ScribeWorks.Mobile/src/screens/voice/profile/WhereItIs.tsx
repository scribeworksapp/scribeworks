/* eslint-disable scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { StyleSheet, Text, View } from 'react-native';
import type { VoiceProfilePlace } from '../../../core/voice/types';
import { fonts, useTheme } from '../../../theme';

interface Line {
  key: string;
  title: string;
  detail: string;
  stateLabel: string;
}

// This phone first, then the server, then the other phones, as the server listed them.
function lines(places: VoiceProfilePlace[], serverName: string): Line[] {
  const line = (place: VoiceProfilePlace, i: number): Line => {
    const key = `${place.kind}-${place.name}-${i}`;
    if (place.kind === 'server') {
      return { key, title: 'Server', detail: serverName, stateLabel: place.stateLabel };
    }
    if (place.current) {
      const detail = [place.name, place.syncedLabel].filter(Boolean).join(' · ');
      return { key, title: 'This phone', detail, stateLabel: place.stateLabel };
    }
    return {
      key,
      title: place.name,
      detail: place.syncedLabel ?? '',
      stateLabel: place.stateLabel,
    };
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
            <Text style={[styles.title, { color: colors.ink }]}>{l.title}</Text>
            {l.detail ? (
              <Text style={[styles.detail, { color: colors.inkMuted }]}>{l.detail}</Text>
            ) : null}
          </View>
          <View style={[styles.pill, { backgroundColor: colors.infoSoft }]}>
            <Text style={[styles.pillText, { color: colors.info }]}>{l.stateLabel}</Text>
          </View>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: 20, overflow: 'hidden' },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    gap: 12,
  },
  divider: { borderBottomWidth: 1 },
  grow: { flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 16 },
  detail: { fontFamily: fonts.regular, fontSize: 13 },
  pill: { borderRadius: 14, paddingHorizontal: 10, paddingVertical: 4, flexShrink: 0 },
  pillText: { fontFamily: fonts.bold, fontSize: 12 },
});
