import { StyleSheet, Text, View } from 'react-native';
import { BottomSheet, Button, fonts, space, type, useTheme } from '../../theme';
import type { RecordingNotice } from './recordingNoticeModel';

export interface NoticeSheetProps {
  open: boolean;
  onClose(): void;
  notices: RecordingNotice[];
  busyId: string | null;
  onAction(notice: RecordingNotice): void;
}

// +N on the banner: every notice, the one in the banner first, each with its long form and its button.
export function NoticeSheet({ open, onClose, notices, busyId, onAction }: NoticeSheetProps) {
  const { colors } = useTheme();
  return (
    <BottomSheet open={open} onClose={onClose} title="Needs your attention" testID="notice-sheet">
      <View style={styles.list}>
        {notices.map((notice) => {
          const [lead, ...tail] = notice.text.split(' · ');
          return (
            <View key={notice.id} style={styles.item} testID={`notice-${notice.id}`}>
              <Text style={[styles.lead, { color: colors.ink }]}>{lead}</Text>
              <Text style={[styles.detail, { color: colors.inkMuted }]}>
                {notice.detail ?? tail.join(' · ')}
              </Text>
              {notice.action ? (
                <Button
                  variant="secondary"
                  size="small"
                  label={notice.action.label}
                  busy={busyId === notice.id}
                  onPress={() => onAction(notice)}
                />
              ) : null}
            </View>
          );
        })}
      </View>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  list: { gap: space.l, paddingHorizontal: space.edge },
  item: { gap: space.xs, alignItems: 'flex-start' },
  lead: { ...type.body, fontFamily: fonts.bold },
  detail: { ...type.small },
});
