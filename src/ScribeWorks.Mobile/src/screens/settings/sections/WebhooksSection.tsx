import { useFocusEffect } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { Linking, StyleSheet, Text, View } from 'react-native';
import type { WebhooksSummary } from '../../../core/webhooks/WebhooksApi';
import { useServices } from '../../../services/ServicesProvider';
import { chromeText, Icon, radius, size, space, Tappable, type, useTheme } from '../../../theme';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule } from '../../../settings/types';
import { settingsSectionTestIds } from '../../screenTestIds';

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
export function WebhooksSection() {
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
      <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <SettingsAnchor rowId="webhooks.webhooks">
          <Tappable
            shape="row"
            accessibilityRole="link"
            disabled={url === null}
            style={styles.row}
            testID="webhooks-row"
            pressedStyle={{ backgroundColor: colors.edge }}
            onPress={() => {
              if (url) void Linking.openURL(url);
            }}
          >
            <Icon name="webhook" color={colors.inkMuted} size={24} />
            <View style={styles.text}>
              <Text numberOfLines={1} style={[type.body, { color: colors.ink }]}>
                Webhooks
              </Text>
              <Text numberOfLines={1} style={[type.small, { color: colors.inkMuted }]}>
                {line}
              </Text>
            </View>
            {summary && summary.mineFailing > 0 ? (
              <View style={[styles.pill, { backgroundColor: colors.dangerSoft }]}>
                <Text {...chromeText} style={[type.caption, { color: colors.danger }]}>
                  {summary.mineFailing} failing
                </Text>
              </View>
            ) : null}
            <Icon name="forward" color={colors.inkMuted} size={20} />
          </Tappable>
        </SettingsAnchor>
      </View>
      <Text style={[type.meta, styles.note, { color: colors.inkMuted }]}>
        Webhooks are added and edited on the web. Tapping opens {host}/settings/webhooks in the
        browser.
      </Text>
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'webhooks.webhooks',
    title: 'Webhooks',
    description: 'How your webhooks are doing; added and edited on the web',
    keywords: ['integration', 'notify', 'http'],
  },
];

export const section: SectionModule = { Component: WebhooksSection, search };

const styles = StyleSheet.create({
  root: { gap: space.s },
  card: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  row: {
    height: size.settingsRow,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space.m,
    paddingHorizontal: space.l,
  },
  text: { flex: 1, justifyContent: 'center' },
  pill: { borderRadius: radius.pill, paddingHorizontal: space.s, paddingVertical: space.xs },
  note: { paddingHorizontal: space.xs },
});
