/* eslint-disable scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { StyleSheet, Switch, Text, View } from 'react-native';
import type { WebhooksSummary } from '../../core/webhooks/WebhooksApi';
import { fonts, Icon, useTheme } from '../../theme';

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

// The line under the switch. `summary` is null when the counts could not be read.
export function sendToWebhooksHint(
  send: boolean,
  summary: Pick<WebhooksSummary, 'mineOn' | 'serverCount'> | null,
): string {
  if (send) return "Your webhooks and the server's get this recording";
  if (!summary) return 'Off: nothing about this recording goes to any webhook';
  const mine = plural(summary.mineOn, 'webhook', 'webhooks');
  const server = plural(summary.serverCount, 'server webhook', 'server webhooks');
  return `Off: nothing about this recording goes to your ${mine} or the ${server}`;
}

// P11: the "Send to webhooks" switch in a recording's ⋯ menu.
export function SendToWebhooksRow({
  value,
  summary,
  error,
  onChange,
}: {
  value: boolean;
  summary: Pick<WebhooksSummary, 'mineOn' | 'serverCount'> | null;
  error: string | null;
  onChange: (send: boolean) => void;
}) {
  const { colors, scheme } = useTheme();
  return (
    <View style={styles.root} testID="send-to-webhooks-row">
      <View style={styles.line}>
        <Icon name="webhook" color={colors.inkMuted} size={22} />
        <View style={styles.grow}>
          <Text style={[styles.label, { color: colors.ink }]}>Send to webhooks</Text>
          <Text style={[styles.hint, { color: colors.inkMuted }]}>
            {sendToWebhooksHint(value, summary)}
          </Text>
        </View>
        <Switch
          accessibilityLabel="Send to webhooks"
          accessibilityState={{ checked: value }}
          value={value}
          trackColor={{ false: colors.edge, true: colors.ok }}
          thumbColor={value || scheme === 'light' ? '#ffffff' : colors.edgeStrong}
          onValueChange={onChange}
        />
      </View>
      {error ? <Text style={[styles.hint, { color: colors.danger }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: 20, paddingVertical: 12, gap: 6 },
  line: { flexDirection: 'row', alignItems: 'center', gap: 16 },
  grow: { flex: 1, gap: 2 },
  label: { fontFamily: fonts.regular, fontSize: 18 },
  hint: { fontFamily: fonts.regular, fontSize: 14, lineHeight: 18 },
});
