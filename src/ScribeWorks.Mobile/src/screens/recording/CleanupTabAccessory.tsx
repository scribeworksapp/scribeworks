import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { space } from '../../theme';
import { CleanRawSwitch } from './cleanup/CleanRawSwitch';
import { hasCleanText } from './cleanup/cleanSegments';
import { CleanupStatus } from './cleanup/CleanupStatus';
import { NoticeToast } from './NoticeToast';
import type { RecordingPage } from './recordingPage';

// D4: Clean/Raw as a compact switch and clean-up's quiet label. The label alone ends the tab row; with clean text there
// is a switch too, and the tab row has no room for both, so the screen gives them a line of their own under the tabs.
// What needs doing about clean-up (retry, clean up again) is the page's banner, in RecordingNotices.
export function CleanupTabAccessory({ page }: { page: RecordingPage }) {
  const { cleanup } = page;
  const [reason, setReason] = useState<string | null>(null);
  return (
    <View style={styles.row}>
      <CleanRawSwitch
        version={cleanup.version}
        hasCleanText={hasCleanText(cleanup.view)}
        onChange={cleanup.setVersion}
      />
      <CleanupStatus
        view={cleanup.view}
        onPickMode={() => page.openSheet('mode')}
        onExplain={setReason}
        error={cleanup.startError}
      />
      {reason ? <NoticeToast text={reason} onDone={() => setReason(null)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: space.s,
  },
});
