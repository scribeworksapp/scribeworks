import { StyleSheet, Text, View } from 'react-native';
import type { ModelState } from '../../../../core/transcribe/ModelStore';
import { chromeText, fonts, radius, space, type, useTheme } from '../../../../theme';

export type PillTone = 'ok' | 'info' | 'danger' | 'wait';

export function Pill({ text, tone }: { text: string; tone: PillTone }) {
  const { colors } = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: colors[`${tone}Soft` as const] }]}>
      <Text {...chromeText} style={[type.small, styles.pillText, { color: colors[tone] }]}>
        {text}
      </Text>
    </View>
  );
}

export function statePill(state: ModelState): { text: string; tone: PillTone } {
  if (state.status === 'ready') return { text: 'Ready', tone: 'ok' };
  if (state.status === 'downloading') {
    // No percentage: it would change the pill's width while it counts. The bar and the bytes done show the progress.
    return { text: 'Downloading', tone: 'info' };
  }
  if (state.status === 'failed') return { text: 'Download failed', tone: 'danger' };
  return { text: 'Not downloaded', tone: 'wait' };
}

const styles = StyleSheet.create({
  pill: { paddingHorizontal: 7, paddingVertical: space.xs / 2, borderRadius: radius.pill },
  pillText: { fontFamily: fonts.bold },
});
