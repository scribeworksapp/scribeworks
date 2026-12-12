import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { whisperLanguages } from '../../../models/modelCatalog';
import { languageName } from '../../../setup/bestModel';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import {
  sectionTestId,
  type SearchEntry,
  type SectionModule,
  type SectionProps,
} from '../../../settings/types';
import { radius, SettingsRow, useTheme } from '../../../theme';
import { OptionSheet } from '../OptionSheet';
import { useModelStore } from './modelControls';

// Settings › Languages you record in: today one Language row, for Whisper models. On Parakeet it is greyed (English only).
// TODO: SCR-1128's list of languages replaces this file; a wizard step draws it the same way, so nothing else changes.
export function LanguagesSection(_props: SectionProps) {
  const { colors } = useTheme();
  const models = useModelStore();
  const [picking, setPicking] = useState(false);

  const catalog = models.catalog();
  const selected = catalog.find((m) => m.id === models.selectedId()) ?? catalog[0];
  const englishOnly = selected.languages !== 'multi';
  const language = models.language();
  const shown = englishOnly ? 'English' : languageName(language);

  return (
    <>
      <View
        style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
        testID={sectionTestId('languages')}
      >
        <SettingsAnchor rowId="languages.language">
          <SettingsRow
            title="Language"
            description={englishOnly ? 'English only' : 'Used when the model is Whisper'}
            wrapDescription
            value={shown}
            chevron={!englishOnly}
            disabled={englishOnly}
            onPress={() => setPicking(true)}
          />
        </SettingsAnchor>
      </View>
      <OptionSheet
        open={picking}
        title="Language"
        selectedKey={language}
        options={whisperLanguages.map((l) => ({ key: l.code, label: l.name }))}
        onClose={() => setPicking(false)}
        onPick={(code) => void models.setLanguage(code)}
      />
    </>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'languages.language',
    title: 'Language',
    description: 'Detect, or the one language you speak',
    keywords: ['whisper', 'detect', 'thai', 'english', 'speech'],
  },
];

export const section: SectionModule = { Component: LanguagesSection, search };

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
});
