import { useRouter } from 'expo-router';
import { useSyncExternalStore } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { cardItems } from '../../../core/setup/cardItems';
import { coreSequence } from '../../../core/setup/sequence';
import { useServices } from '../../../services/ServicesProvider';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import type { SearchEntry, SectionModule } from '../../../settings/types';
import { useSetupFacts } from '../../../setup/useSetupFacts';
import { radius, SettingsRow, type, useTheme } from '../../../theme';

// A member's steps, counted from the sequence so the note can't go stale.
const coreStepsNote = `The ${coreSequence({}).length} steps, with your current choices`;

// Settings › About & help › Setup: run the wizard again, and bring the "Finish setting up" card back once it was
// dismissed (D9). The wizard route and the card rule are the setup store's and the wizard's, not this section's.
export function SetupSection() {
  const { colors } = useTheme();
  const router = useRouter();
  const { setup } = useServices();
  const state = useSyncExternalStore(setup.subscribe, setup.get);
  const facts = useSetupFacts();
  const left = cardItems(state, facts).length;
  const both = facts.adminSteps?.aiProvider && facts.adminSteps.whoCanJoin;
  const showFinish = state.cardDismissed && left > 0;

  return (
    <View style={styles.group} testID="section-settings-setup">
      <View style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}>
        <SettingsAnchor rowId="setup.run-again">
          <SettingsRow
            testID="setup-run-again"
            icon="refresh"
            title="Run setup again"
            description={both ? 'The 7 steps, with your current choices' : coreStepsNote}
            chevron
            onPress={() => router.push('/setup?mode=again' as never)}
          />
        </SettingsAnchor>
        {showFinish ? (
          <SettingsAnchor rowId="setup.finish">
            <View style={[styles.divider, { borderColor: colors.edge }]}>
              <SettingsRow
                testID="setup-finish"
                icon="check"
                title="Finish setting up"
                description="Brings back the card on Recordings"
                right={
                  <Text style={[type.small, { color: colors.inkMuted }]}>{`${left} left`}</Text>
                }
                chevron
                onPress={() => void setup.restoreCard().then(() => router.navigate('/'))}
              />
            </View>
          </SettingsAnchor>
        ) : null}
      </View>
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'setup.run-again',
    title: 'Run setup again',
    description: coreStepsNote,
    keywords: ['wizard', 'first run', 'onboarding'],
  },
  {
    rowId: 'setup.finish',
    title: 'Finish setting up',
    description: 'Brings back the card on Recordings',
    keywords: ['card', 'optional steps', 'wizard'],
  },
];

export const section: SectionModule = { Component: SetupSection, search };

const styles = StyleSheet.create({
  group: { gap: 0 },
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
