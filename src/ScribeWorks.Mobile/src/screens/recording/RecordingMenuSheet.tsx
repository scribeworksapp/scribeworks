import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { WebhooksSummary } from '../../core/webhooks/WebhooksApi';
import { fonts, Icon, type IconName, useTheme } from '../../theme';
import { SendToWebhooksRow } from './SendToWebhooksRow';

export interface RecordingMenuSheetProps {
  open: boolean;
  onClose: () => void;
  hasSummary: boolean;
  hasTranscript: boolean;
  hasAudio: boolean;
  sendToWebhooks: boolean;
  webhookSummary: Pick<WebhooksSummary, 'mineOn' | 'serverCount'> | null;
  webhookError: string | null;
  onCopySummary: () => void;
  onShareSummary: () => void;
  onShareTranscript: () => void;
  onRename: () => void;
  onTranscribeAgain: () => void;
  onSendToWebhooksChange: (send: boolean) => void;
  onDelete: () => void;
}

// SCR-3 P12 and SCR-9 P11: the ⋯ menu of a recording as a bottom sheet.
export function RecordingMenuSheet(props: RecordingMenuSheetProps) {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  if (!props.open) return null;

  const showTop = props.hasSummary || props.hasTranscript;

  return (
    <Modal visible transparent animationType="fade" onRequestClose={props.onClose}>
      <View style={styles.backdrop} testID="recording-menu">
        <Pressable
          accessibilityLabel="Close menu"
          accessibilityRole="button"
          style={StyleSheet.absoluteFill}
          onPress={props.onClose}
        />
        <View
          style={[
            styles.sheet,
            {
              backgroundColor: colors.panel,
              borderColor: colors.edge,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
          <View style={[styles.handle, { backgroundColor: colors.edgeStrong }]} />
          <ScrollView bounces={false}>
            {props.hasSummary && (
              <Row icon="copy" label="Copy summary" onPress={props.onCopySummary} />
            )}
            {props.hasSummary && (
              <Row
                icon="share"
                label="Share summary"
                detail="As text, to any app"
                onPress={props.onShareSummary}
              />
            )}
            {props.hasTranscript && (
              <Row icon="share" label="Share transcript" onPress={props.onShareTranscript} />
            )}
            {showTop && <Divider />}
            <Row icon="edit" label="Rename" onPress={props.onRename} />
            {props.hasAudio && (
              <Row
                icon="refresh"
                label="Transcribe again"
                detail={props.hasSummary ? 'The summary is made again afterwards' : undefined}
                onPress={props.onTranscribeAgain}
              />
            )}
            <Divider />
            <SendToWebhooksRow
              value={props.sendToWebhooks}
              summary={props.webhookSummary}
              error={props.webhookError}
              onChange={props.onSendToWebhooksChange}
            />
            <Divider />
            <Row icon="warning" label="Delete recording" tone="danger" onPress={props.onDelete} />
            {props.hasSummary && (
              <Text style={[styles.footer, { color: colors.inkMuted }]}>
                To edit the summary or change its template, open the recording on the web.
              </Text>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

function Divider() {
  const { colors } = useTheme();
  return <View style={[styles.divider, { backgroundColor: colors.edge }]} />;
}

function Row({
  icon,
  label,
  detail,
  tone,
  onPress,
}: {
  icon: IconName;
  label: string;
  detail?: string;
  tone?: 'danger';
  onPress: () => void;
}) {
  const { colors } = useTheme();
  const color = tone === 'danger' ? colors.danger : colors.ink;
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.row}>
      <Icon name={icon} color={tone === 'danger' ? colors.danger : colors.inkMuted} size={22} />
      <View style={styles.grow}>
        <Text style={[styles.label, { color }]}>{label}</Text>
        {detail ? <Text style={[styles.detail, { color: colors.inkMuted }]}>{detail}</Text> : null}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0,0,0,0.4)' },
  sheet: {
    maxHeight: '90%',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    borderWidth: 1,
  },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, marginVertical: 12 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
    paddingHorizontal: 20,
    paddingVertical: 14,
  },
  grow: { flex: 1, gap: 2 },
  label: { fontFamily: fonts.regular, fontSize: 18 },
  detail: { fontFamily: fonts.regular, fontSize: 15, lineHeight: 20 },
  divider: { height: 1, marginHorizontal: 20 },
  footer: {
    fontFamily: fonts.regular,
    fontSize: 15,
    lineHeight: 21,
    paddingHorizontal: 20,
    paddingTop: 12,
  },
});
