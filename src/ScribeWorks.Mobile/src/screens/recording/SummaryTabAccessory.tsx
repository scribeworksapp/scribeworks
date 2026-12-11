import { StyleSheet, Text } from 'react-native';
import type { SummaryCard } from '../../core/summary/types';
import { chromeText, type, useTheme } from '../../theme';
import type { RecordingPage } from './recordingPage';

// The template label ("Meeting · detected") at the end of the tab row, on the Summary tab, once there is a summary.
// The shared recording screen draws it from its own card.
export function SummaryTemplateLabel({ card }: { card: SummaryCard | null }) {
  const { colors } = useTheme();
  if (card?.state !== 'ready') return null;
  return (
    <Text
      numberOfLines={1}
      style={[styles.label, { color: colors.inkMuted }]}
      testID="summary-template-chip"
      {...chromeText}
    >
      {card.template?.label ?? 'Summary'}
    </Text>
  );
}

export function SummaryTabAccessory({ page }: { page: RecordingPage }) {
  return <SummaryTemplateLabel card={page.summary.card} />;
}

const styles = StyleSheet.create({ label: { ...type.small } });
