import { useEffect, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import type { WebhooksSummary } from '../../core/webhooks/WebhooksApi';
import { chromeText, Icon, size, space, Toggle, type, useTheme, useToast } from '../../theme';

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

// P11: the "Send to webhooks" switch in a recording's ⋯ menu. The switch flips at once. The page reports a failed save
// through `error` and leaves `value` as it was, so the row says why in a toast and the switch goes back to `value`.
export function SendToWebhooksRow({
  value,
  summary,
  error,
  onChange,
}: {
  value: boolean;
  summary: Pick<WebhooksSummary, 'mineOn' | 'serverCount'> | null;
  error: string | null;
  onChange: (send: boolean) => Promise<void>;
}) {
  const { colors } = useTheme();
  // Held in a ref: the toaster changes identity on every toast, and showing one must not run this effect again.
  const toast = useRef(useToast());
  toast.current = useToast();
  useEffect(() => {
    if (error) toast.current.show(error, { tone: 'error' });
  }, [error]);
  return (
    <View style={styles.row} testID="send-to-webhooks-row">
      <View style={styles.iconColumn}>
        <Icon name="webhook" color={colors.ink} size={24} />
      </View>
      <View style={styles.text}>
        <Text numberOfLines={1} {...chromeText} style={[type.body, { color: colors.ink }]}>
          Send to webhooks
        </Text>
        <Text {...chromeText} style={[type.small, { color: colors.inkMuted }]}>
          {sendToWebhooksHint(value, summary)}
        </Text>
      </View>
      {/* Remounting on a new error puts the switch back on `value`, which the failed save left alone. */}
      <Toggle
        key={error ?? 'saved'}
        value={value}
        accessibilityLabel="Send to webhooks"
        onChange={onChange}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    minHeight: size.listRow2,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: space.edge,
    paddingVertical: space.s,
    gap: space.m,
  },
  iconColumn: { width: 24, alignItems: 'center' },
  text: { flex: 1 },
});
