import { StyleSheet, Text, View } from 'react-native';
import { Button, fonts, radius, space, type, useTheme } from '../../theme';
import type { NoticeAction, ServerFailureModel } from './recordingNotices';

export interface ServerFailedCardProps {
  failure: ServerFailureModel;
  // The kind of the action that is running, or null.
  busyKind: string | null;
  // The last tap's call failed before the server could answer.
  callFailed: boolean;
  onAction(action: NoticeAction): void;
}

// Stands in for the transcript when the server could not write one: what happened, and the two ways on.
export function ServerFailedCard({
  failure,
  busyKind,
  callFailed,
  onAction,
}: ServerFailedCardProps) {
  const { colors } = useTheme();
  return (
    <View
      testID="server-failed"
      style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}
    >
      <Text style={[styles.title, { color: colors.ink }]}>{failure.title}</Text>
      <Text style={[styles.detail, { color: colors.inkMuted }]}>{failure.detail}</Text>
      {callFailed ? (
        <Text
          testID="server-failed-call"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={[styles.detail, { color: colors.danger }]}
        >
          That didn't start. Check your connection and try again.
        </Text>
      ) : null}
      <View style={styles.actions}>
        {failure.actions.map((action, i) => (
          <Button
            key={action.kind}
            testID={`server-failed-${action.kind}`}
            variant={i === 0 ? 'primary' : 'secondary'}
            size="small"
            label={action.label}
            busy={busyKind === action.kind}
            disabled={busyKind !== null}
            onPress={() => onAction(action)}
          />
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: space.s,
    padding: space.l,
    borderWidth: 1,
    borderRadius: radius.card,
  },
  title: { ...type.body, fontFamily: fonts.bold },
  detail: { ...type.small },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.s, paddingTop: space.xs },
});
