import { StyleSheet, View } from 'react-native';
import { BottomSheet, space } from '../../theme';
import { useCloudSpeech, WhatLeavesPanel } from './WhatLeavesPanel';

export const whatLeavesSheetTestId = 'what-leaves-sheet';

// The same page as setup's Upload and privacy step, opened from Processing & upload.
export function WhatLeavesSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const cloud = useCloudSpeech();
  return (
    <BottomSheet
      open={open}
      onClose={onClose}
      title="What leaves this phone"
      testID={whatLeavesSheetTestId}
    >
      <View style={styles.body}>
        <WhatLeavesPanel cloud={cloud} />
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({ body: { paddingHorizontal: space.l, paddingBottom: space.l } });
