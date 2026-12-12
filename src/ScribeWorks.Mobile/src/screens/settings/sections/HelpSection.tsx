import { Linking, StyleSheet, View } from 'react-native';
import { REPO_URL, versionWithBuild } from '../../../settings/summaries/about';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import { sectionTestId, type SearchEntry, type SectionModule } from '../../../settings/types';
import { Icon, radius, SettingsRow, useTheme } from '../../../theme';

export const GUIDES_URL = 'https://docs.scribeworks.app';

// The project's new-issue page, with the app version already in the body (D22).
export function feedbackUrl(): string {
  return `${REPO_URL}/issues/new?body=${encodeURIComponent(`App version: ${versionWithBuild()}\n\n`)}`;
}

const open = (url: string) => void Linking.openURL(url);

// Settings › About & help › Help: the guides and a way to send feedback.
export function HelpSection() {
  const { colors } = useTheme();
  const divider = [styles.divider, { borderColor: colors.edge }];
  return (
    <View
      testID={sectionTestId('help')}
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
    >
      <SettingsAnchor rowId="help.guides">
        <SettingsRow
          testID="help-guides"
          title="Guides"
          description="docs.scribeworks.app"
          right={<Icon name="external" color={colors.inkMuted} size={20} />}
          onPress={() => open(GUIDES_URL)}
        />
      </SettingsAnchor>
      <SettingsAnchor rowId="help.feedback">
        <View style={divider}>
          <SettingsRow
            testID="help-feedback"
            title="Send feedback"
            description="With this phone's app version attached"
            chevron
            onPress={() => open(feedbackUrl())}
          />
        </View>
      </SettingsAnchor>
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'help.guides',
    title: 'Guides',
    description: 'docs.scribeworks.app',
    keywords: ['docs', 'documentation', 'help', 'how to'],
  },
  {
    rowId: 'help.feedback',
    title: 'Send feedback',
    description: "With this phone's app version attached",
    keywords: ['bug', 'issue', 'report', 'contact'],
  },
];

export const section: SectionModule = { Component: HelpSection, search };

const styles = StyleSheet.create({
  root: { borderWidth: StyleSheet.hairlineWidth, borderRadius: radius.card, overflow: 'hidden' },
  divider: { borderTopWidth: StyleSheet.hairlineWidth },
});
