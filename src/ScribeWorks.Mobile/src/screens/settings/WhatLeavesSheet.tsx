import { StyleSheet, Text, View } from 'react-native';
import { BottomSheet, fonts, radius, space, type, useTheme } from '../../theme';
import { useServerTranscription } from '../../serverTranscription/useServerTranscription';
import { WhatLeavesPanel } from './WhatLeavesPanel';

export const whatLeavesSheetTestId = 'what-leaves-sheet';

// The same page as setup's Upload and privacy step, opened from Processing & upload.
export function WhatLeavesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { colors } = useTheme();
  const { inEffect } = useServerTranscription();
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="What leaves this phone"
      testID={whatLeavesSheetTestId}
    >
      <View style={styles.body}>
        <WhatLeavesPanel />
        {inEffect ? null : (
          <Text
            style={[type.small, styles.details, { color: colors.ink, borderColor: colors.edge }]}
          >
            <Text style={{ fontFamily: fonts.semibold }}>With each transcript: </Text>
            the phone model, the system and app version, the speech model, how long transcribing
            took, pauses for heat or low battery, and whether your vocabulary was used.
          </Text>
        )}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: space.l, paddingBottom: space.l, gap: space.m },
  details: { borderWidth: 1, borderRadius: radius.card, padding: space.m },
});
