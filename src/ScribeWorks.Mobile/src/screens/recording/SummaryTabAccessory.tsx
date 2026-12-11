import { StyleSheet, Text } from 'react-native';
import { chromeText, type, useTheme } from '../../theme';
import type { RecordingPage } from './recordingPage';

// The template label ("Meeting · detected") at the end of the tab row, on the Summary tab, once there is a summary.
export function SummaryTabAccessory({ page }: { page: RecordingPage }) {
  const { colors } = useTheme();
  const card = page.summary.card;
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

const styles = StyleSheet.create({ label: { ...type.small } });
