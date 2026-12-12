import { Linking, StyleSheet, View } from 'react-native';
import { REPO_URL, versionWithBuild } from '../../../settings/summaries/about';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import { sectionTestId, type SearchEntry, type SectionModule } from '../../../settings/types';
import { radius, SettingsRow, useTheme } from '../../../theme';

// Settings › About & help › About: the version and build. Nothing checks the stores, so there is no "Up to date" (D22).
export const LICENCES_URL = `${REPO_URL}/blob/main/LICENSE`;

export function AboutAppSection() {
  const { colors } = useTheme();
  return (
    <View
      testID={sectionTestId('about-app')}
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
    >
      <SettingsAnchor rowId="about-app.version">
        <SettingsRow testID="about-version" title="Version" value={versionWithBuild()} />
      </SettingsAnchor>
      <SettingsAnchor rowId="about-app.licences">
        <View style={[styles.divider, { borderColor: colors.edge }]}>
          <SettingsRow
            testID="help-licences"
            title="Open-source licences"
            chevron
            onPress={() => void Linking.openURL(LICENCES_URL)}
          />
        </View>
      </SettingsAnchor>
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'about-app.version',
    title: 'Version',
    keywords: ['build', 'app version', 'update'],
  },
  {
    rowId: 'about-app.licences',
    title: 'Open-source licences',
    keywords: ['licenses', 'legal', 'mit'],
  },
];

export const section: SectionModule = { Component: AboutAppSection, search };

const styles = StyleSheet.create({
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
