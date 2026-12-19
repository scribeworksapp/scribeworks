import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { WebhooksSummary } from '../../core/webhooks/WebhooksApi';
import { BottomSheet, chromeText, SheetRow, space, type, useTheme } from '../../theme';
import { SendToWebhooksRow } from './SendToWebhooksRow';

export interface RecordingMenuSheetProps {
  open: boolean;
  onClose: () => void;
  hasSummary: boolean;
  hasTranscript: boolean;
  canTranscribeAgain: boolean;
  sendToWebhooks: boolean;
  webhookSummary: Pick<WebhooksSummary, 'mineOn' | 'serverCount'> | null;
  webhookError: string | null;
  onCopySummary: () => void;
  onShareSummary: () => void;
  onShareTranscript: () => void;
  onRename: () => void;
  // The row is busy until this returns; the page closes the menu itself.
  onTranscribeAgain: () => void | Promise<void>;
  onDetails: () => void;
  onSendToWebhooksChange: (send: boolean) => Promise<void>;
  onDelete: () => void;
}

// SCR-3 P12 and SCR-9 P11: the ⋯ menu of a recording as a bottom sheet (S1).
export function RecordingMenuSheet(props: RecordingMenuSheetProps) {
  const { colors } = useTheme();
  const [again, setAgain] = useState(false);

  // The sheet is not a native Modal, so an Alert or the share sheet can open as soon as it starts closing.
  const run = (action: () => void) => {
    props.onClose();
    action();
  };
  const transcribeAgain = async () => {
    setAgain(true);
    try {
      await props.onTranscribeAgain();
    } finally {
      setAgain(false);
    }
  };

  const showTop = props.hasSummary || props.hasTranscript;
  const divider = <View style={[styles.divider, { backgroundColor: colors.edge }]} />;

  return (
    <BottomSheet open={props.open} onClose={props.onClose} testID="recording-menu" scroll>
      {props.hasSummary && (
        <SheetRow icon="copy" label="Copy summary" onPress={() => run(props.onCopySummary)} />
      )}
      {props.hasSummary && (
        <SheetRow
          icon="share"
          label="Share summary"
          detail="As text, to any app"
          onPress={() => run(props.onShareSummary)}
        />
      )}
      {props.hasTranscript && (
        <SheetRow
          icon="share"
          label="Share transcript"
          onPress={() => run(props.onShareTranscript)}
        />
      )}
      {showTop && divider}
      <SheetRow icon="edit" label="Rename" onPress={() => run(props.onRename)} />
      {props.canTranscribeAgain && (
        <SheetRow
          icon="refresh"
          label="Transcribe again"
          detail={props.hasSummary ? 'The summary is made again afterwards' : undefined}
          busy={again}
          onPress={() => void transcribeAgain()}
        />
      )}
      <SheetRow icon="info" label="Details" onPress={() => run(props.onDetails)} />
      {divider}
      <SendToWebhooksRow
        value={props.sendToWebhooks}
        summary={props.webhookSummary}
        error={props.webhookError}
        onChange={props.onSendToWebhooksChange}
      />
      {divider}
      <SheetRow icon="delete" label="Delete recording" danger onPress={() => run(props.onDelete)} />
      {props.hasSummary && (
        <Text {...chromeText} style={[type.small, styles.footer, { color: colors.inkMuted }]}>
          To edit the summary or change its template, open the recording on the web.
        </Text>
      )}
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  divider: { height: 1 },
  footer: { paddingHorizontal: space.edge, paddingTop: space.m },
});
