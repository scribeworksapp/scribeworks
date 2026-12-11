import { useFocusEffect } from 'expo-router';
import { useCallback, useState, useSyncExternalStore } from 'react';
import { Linking, StyleSheet, View } from 'react-native';
import type { AgentsPage } from '../../agents/agentsApi';
import { useServices } from '../../services/ServicesProvider';
import { Icon, ListRow, radius, SectionHeader, SettingsRow, useTheme } from '../../theme';
import { settingsSectionTestIds } from '../screenTestIds';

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
      <SectionHeader label="Agents" />
      <View style={[styles.card, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        {loaded === 'failed' ? (
          <ListRow title="Couldn't load agents" />
        ) : (
          <SettingsRow
            icon="agent"
            title="Connected agents"
            description={
              loaded.agents.length === 0
                ? 'No agents connected · connect on the web'
                : loaded.summaryLabel === null
                  ? 'manage on the web'
                  : `${loaded.summaryLabel} · manage on the web`
            }
            value={String(loaded.agents.length)}
            right={<Icon name="external" color={colors.inkMuted} size={20} />}
            onPress={() => void Linking.openURL(url)}
          />
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
});
