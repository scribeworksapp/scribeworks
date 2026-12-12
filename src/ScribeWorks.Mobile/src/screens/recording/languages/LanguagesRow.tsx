import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { spansLabel } from '../../../core/languages/spans';
import type { LocalRecording, Segment } from '../../../core/recordings/types';
import { chromeText, fonts, mono, radius, space, type, useTheme } from '../../../theme';
import { durationLabel } from '../../home/recordingRows';
import { languageDetails, partText, partWidths } from './languageSummary';

export interface LanguagesRowProps {
  rec: LocalRecording;
  segments: Segment[];
  // The last row of the card draws no bottom border.
  last?: boolean;
}

// A2: the "Languages" row of the details sheet, under "Transcribed": how many were heard, the spans as a bar with their
// codes and times, and the shares. A recording with no spans draws nothing.
export function LanguagesRow({ rec, segments, last }: LanguagesRowProps) {
  const { colors } = useTheme();
  const [barWidth, setBarWidth] = useState(0);
  const details = languageDetails(rec.languages, segments, rec.durationMs);
  if (!details) return null;
  const spans = rec.languages ?? [];
  const desc = [type.small, { color: colors.inkMuted }];
  const figures = [type.small, { color: colors.inkMuted, fontFamily: mono }];
  // One span: no bar, just the names.
  const single = details.parts.length === 1;
  const widths = partWidths(details.parts, barWidth, MIN_PART);
  const clocks = [...details.parts.map((p) => p.fromMs), rec.durationMs];
  return (
    <View
      style={[styles.row, { borderColor: colors.edge }, last && styles.last]}
      testID="languages-row"
    >
      <View style={styles.head}>
        <Text {...chromeText} style={[type.body, { color: colors.ink, fontFamily: fonts.bold }]}>
          Languages
        </Text>
        {details.count > 0 ? <Text style={desc}>{String(details.count)}</Text> : null}
      </View>
      {single ? (
        <Text style={desc}>{details.names}</Text>
      ) : (
        <>
          <View
            accessible
            accessibilityLabel={spansLabel(spans)}
            testID="languages-bar"
            onLayout={(e) => setBarWidth(e.nativeEvent.layout.width)}
            style={[styles.bar, { borderColor: colors.edge }]}
          >
            {details.parts.map((part, i) => (
              <View
                key={part.fromMs}
                testID="languages-bar-part"
                style={[
                  styles.part,
                  { flex: part.toMs - part.fromMs },
                  i > 0 && { borderLeftWidth: 2, borderLeftColor: colors.ground },
                  { backgroundColor: part.multiple ? colors.infoSoft : colors.okSoft },
                ]}
              >
                <Text
                  {...chromeText}
                  numberOfLines={1}
                  style={[
                    type.small,
                    { fontFamily: fonts.bold, color: part.multiple ? colors.info : colors.ok },
                  ]}
                >
                  {barWidth > 0 ? partText(part, widths[i]) : part.short}
                </Text>
              </View>
            ))}
          </View>
          <View style={styles.times}>
            {clocks.map((ms, i) => (
              <Text key={i} style={figures}>
                {durationLabel(ms)}
              </Text>
            ))}
          </View>
        </>
      )}
      {details.heard ? <Text style={desc}>{details.heard}</Text> : null}
    </View>
  );
}

const MIN_PART = 44;

const styles = StyleSheet.create({
  row: {
    paddingHorizontal: space.l,
    paddingVertical: space.m,
    gap: space.s,
    borderBottomWidth: 1,
  },
  last: { borderBottomWidth: 0 },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  bar: {
    flexDirection: 'row',
    height: 32,
    borderWidth: 1,
    borderRadius: radius.control,
    overflow: 'hidden',
  },
  part: { justifyContent: 'center', paddingHorizontal: space.s, minWidth: MIN_PART },
  times: { flexDirection: 'row', justifyContent: 'space-between' },
});
