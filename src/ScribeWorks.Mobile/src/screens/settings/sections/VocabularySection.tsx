import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import type { StoredVocabulary } from '../../../core/vocabulary/types';
import { useServices } from '../../../services/ServicesProvider';
import { SettingsAnchor } from '../../../settings/SettingsAnchor';
import { sectionTestId, type SearchEntry, type SectionModule } from '../../../settings/types';
import { radius, SettingsRow, useTheme } from '../../../theme';
import { syncedLabel } from '../syncedLabel';

// Settings › Vocabulary: one row that says how many words the server applies and opens the vocabulary page.
export function VocabularySection() {
  const { colors } = useTheme();
  const { vocabularyStore } = useServices();
  const router = useRouter();
  const [vocabulary, setVocabulary] = useState<StoredVocabulary | null>(null);
  useEffect(() => {
    let live = true;
    void vocabularyStore.load().then((v) => live && setVocabulary(v));
    return () => {
      live = false;
    };
  }, [vocabularyStore]);

  return (
    <View
      style={[styles.root, { backgroundColor: colors.panel, borderColor: colors.edge }]}
      testID={sectionTestId('vocabulary')}
    >
      <SettingsAnchor rowId="vocabulary.vocabulary">
        <SettingsRow
          title="Vocabulary"
          testID="vocabulary-row"
          description={
            vocabulary
              ? `Names and terms · synced ${syncedLabel(vocabulary.syncedAt)}`
              : 'Names and terms you use'
          }
          value={vocabulary ? `${vocabulary.counts.all} words` : undefined}
          chevron
          onPress={() => router.push('/vocabulary')}
        />
      </SettingsAnchor>
    </View>
  );
}

const search: readonly SearchEntry[] = [
  {
    rowId: 'vocabulary.vocabulary',
    title: 'Vocabulary',
    description: 'Names and terms you use',
    keywords: ['words', 'names', 'terms', 'hotwords', 'dictionary'],
  },
];

export const section: SectionModule = { Component: VocabularySection, search };

const styles = StyleSheet.create({
  root: { borderWidth: 1, borderRadius: radius.card, overflow: 'hidden' },
});
