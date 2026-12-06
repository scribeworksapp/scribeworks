import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState, useSyncExternalStore } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { createAgentsApi, type AgentsPage } from '../../agents/agentsApi';
import { useServices } from '../../services/ServicesProvider';
import { fonts, Icon, useTheme } from '../../theme';
import { expoHttpPorts } from '../../upload/expoHttpPorts';
import { settingsSectionTestIds } from '../screenTestIds';

// null while loading, 'failed' when the page couldn't be fetched.
type Loaded = AgentsPage | 'failed' | null;

// P10: one Agents row. Agents are connected and managed on the web only; a tap opens that page in the browser.
export function AgentsSection() {
  const { colors } = useTheme();
  const { session } = useServices();
  const current = useSyncExternalStore(session.subscribe, session.get);
  const api = useMemo(() => createAgentsApi(session, expoHttpPorts), [session]);
  const [loaded, setLoaded] = useState<Loaded>(null);

  useFocusEffect(
    useCallback(() => {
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
    }, [api]),
  );

  if (!current || loaded === null) return null;
  const url = `${current.serverUrl.replace(/\/+$/, '')}/settings/agents#connected`;

  return (
    <View style={styles.group} testID={settingsSectionTestIds.agents}>
      <Text style={[styles.header, { color: colors.inkMuted }]}>AGENTS</Text>
      {loaded === 'failed' ? (
        <View style={[styles.row, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
          <Text style={[styles.desc, { color: colors.inkMuted }]}>Couldn't load agents</Text>
        </View>
      ) : (
        <Pressable
          accessibilityRole="link"
          style={[styles.row, { backgroundColor: colors.panel, borderColor: colors.edge }]}
          onPress={() => void Linking.openURL(url)}
        >
          <Icon name="agent" color={colors.inkMuted} size={24} />
          <View style={styles.grow}>
            <Text style={[styles.title, { color: colors.ink }]}>Connected agents</Text>
            <Text style={[styles.desc, { color: colors.inkMuted }]}>
              {loaded.agents.length === 0
                ? 'No agents connected · connect on the web'
                : `${loaded.summaryLabel ?? 'Not used yet'} · manage on the web`}
            </Text>
          </View>
          <Text style={[styles.count, { color: colors.inkMuted }]}>{loaded.agents.length}</Text>
          <Icon name="external" color={colors.inkMuted} size={22} />
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  group: { gap: 8 },
  header: { fontFamily: fonts.bold, fontSize: 14, letterSpacing: 1, paddingHorizontal: 4 },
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
  count: { fontFamily: fonts.semibold, fontSize: 16 },
});
