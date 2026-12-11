/* eslint-disable scribeworks/no-raw-pressable, scribeworks/no-raw-font-size -- SCR-1133: removed when this file is brought into line */
import { useFocusEffect } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import type { WebhooksSummary } from '../../core/webhooks/WebhooksApi';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';

// null while loading, 'unreachable' when the summary couldn't be fetched.
type Loaded = WebhooksSummary | 'unreachable' | null;

function describe(summary: WebhooksSummary): string {
  const parts: string[] = [];
  if (summary.mineOn > 0) parts.push(`${summary.mineOn} of yours on`);
  if (summary.serverCount > 0) {
    parts.push(`${summary.serverCount} server webhooks also get your recordings`);
  }
  return parts.length > 0 ? parts.join(' · ') : 'None yet';
}

// The address's host, or "the server" when there is none or it can't be read.
function hostOf(url: string | null): string {
  try {
    return url ? new URL(url).host : 'the server';
  } catch {
    return 'the server';
  }
}

// P10 › Integrations: one Webhooks row that says how the person's webhooks are doing and opens the web page. Webhooks are
// added and edited on the web only.
export function IntegrationsSection() {
  const { colors } = useTheme();
  const { webhooks, session } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const [loaded, setLoaded] = useState<Loaded>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      webhooks.summary().then(
        (summary) => {
          if (active) setLoaded(summary);
        },
        () => {
          if (active) setLoaded('unreachable');
        },
      );
      return () => {
        active = false;
      };
    }, [webhooks]),
  );

  const summary = loaded !== null && loaded !== 'unreachable' ? loaded : null;
  const unreachable = loaded === 'unreachable' || (loaded === null && current === null);
  const url = summary?.settingsUrl ?? (current ? `${current.serverUrl}/settings/webhooks` : null);
  const host = hostOf(url);
  const line = unreachable ? "Can't reach the server" : summary ? describe(summary) : '';

  return (
    <View style={styles.root} testID={settingsSectionTestIds.integrations}>
      <Pressable
        accessibilityRole="link"
        style={[styles.row, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        disabled={url === null}
        onPress={() => {
          if (url) void Linking.openURL(url);
        }}
      >
        <Icon name="webhook" color={colors.inkMuted} size={24} />
        <View style={styles.grow}>
          <Text style={[styles.title, { color: colors.ink }]}>Webhooks</Text>
          <Text style={[styles.desc, { color: colors.inkMuted }]}>{line}</Text>
        </View>
        {summary && summary.mineFailing > 0 ? (
          <View style={[styles.pill, { backgroundColor: colors.dangerSoft }]}>
            <Text style={[styles.pillText, { color: colors.danger }]}>
              {summary.mineFailing} failing
            </Text>
          </View>
        ) : null}
        <Icon name="forward" color={colors.inkMuted} size={22} />
      </Pressable>
      <Text style={[styles.note, { color: colors.inkMuted }]}>
        Webhooks are added and edited on the web. Tapping opens {host}/settings/webhooks in the
        browser.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 20,
    paddingHorizontal: 16,
    paddingVertical: 18,
    gap: 10,
  },
  grow: { flex: 1 },
  title: { fontFamily: fonts.bold, fontSize: 18 },
  desc: { fontFamily: fonts.regular, fontSize: 16 },
  pill: { borderRadius: 999, paddingHorizontal: 8, paddingVertical: 4 },
  pillText: { fontFamily: fonts.bold, fontSize: 14 },
  note: { fontFamily: fonts.regular, fontSize: 14, paddingHorizontal: 4 },
});
