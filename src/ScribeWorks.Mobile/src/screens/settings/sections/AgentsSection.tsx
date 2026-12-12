import { useFocusEffect } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import type { AgentsPage } from '../../../agents/agentsApi';
import { useServices } from '../../../services/ServicesProvider';
import { Icon, radius, SettingsRow, useTheme } from '../../../theme';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule } from '../../../settings/types';
import { settingsSectionTestIds } from '../../screenTestIds';

// null while loading, 'failed' when the page couldn't be fetched.
type Loaded = AgentsPage | 'failed' | null;

// P10: one Agents row. Agents are connected and managed on the web only; a tap opens that page in the browser.
export function AgentsSection() {
  const { colors } = useTheme();
  const { session, agents: api } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const signedIn = current !== null;
  const [loaded, setLoaded] = useState<Loaded>(null);

  useFocusEffect(
    useCallback(() => {
      if (!signedIn) return undefined;
      let active = true;
      api.get().then(
        (page) => {
          if (active) setLoaded(page);
        },
        () => {
          if (active) setLoaded('failed');
        },
      );
      return () => {
        active = false;
      };
    }, [api, signedIn]),
  );

  if (!current || loaded === null) return null;
  const url = `${current.serverUrl.replace(/\/+$/, '')}/settings/agents#connected`;

  return (
    <View testID={settingsSectionTestIds.agents}>
      <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <SettingsAnchor rowId="agents.connected">
          <SettingsRow
            icon="agent"
            title={loaded === 'failed' ? "Couldn't load agents" : 'Connected agents'}
            description={
              loaded === 'failed'
                ? 'manage on the web'
                : loaded.agents.length === 0
                  ? 'No agents connected · connect on the web'
                  : loaded.summaryLabel === null
                    ? 'manage on the web'
                    : `${loaded.summaryLabel} · manage on the web`
            }
            value={loaded === 'failed' ? undefined : String(loaded.agents.length)}
            right={<Icon name="external" color={colors.inkMuted} size={20} />}
            onPress={() => void Linking.openURL(url)}
          />
        </SettingsAnchor>
      </View>
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'agents.connected',
    title: 'Connected agents',
    description: 'Manage on the web',
    keywords: ['agent', 'mcp', 'claude', 'connect'],
  },
];

export const section: SectionModule = { Component: AgentsSection, search };

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
});
