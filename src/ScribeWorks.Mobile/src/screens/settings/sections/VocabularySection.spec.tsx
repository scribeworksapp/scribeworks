import { render, screen } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import { createFakeModelStore } from '../../../core/transcribe/fakeTranscribe';
import { createFakeVocabularyStore } from '../../../core/vocabulary/fakeVocabularyStore';
import { ToastProvider } from '../../../theme';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { VocabularySection } from './VocabularySection';

// The height of the row a text sits in: the first ancestor whose style sets one.
function rowHeight(element: ReturnType<typeof screen.getByText>): number | undefined {
  for (let node: typeof element | null = element; node; node = node.parent) {
    const style = StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>);
    // Two-line rows have a least height: they grow with the text size.
    const height = style?.minHeight ?? style?.height;
    if (typeof height === 'number') return height;
  }
  return undefined;
}

describe('transcription settings', () => {
  it('shows the vocabulary count and when it synced', async () => {
    const vocabularyStore = createFakeVocabularyStore({
      stamp: 's',
      syncedAt: new Date(Date.now() - 2 * 60000).toISOString(),
      hotwords: [],
      counts: { all: 64, mine: 23, server: 41 },
      rows: [],
    });
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ models: createFakeModelStore(), vocabularyStore }}>
          <VocabularySection />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(await screen.findByText('64 words')).toBeOnTheScreen();
    expect(screen.getByText(/synced 2 min ago/)).toBeOnTheScreen();
  });
});

describe('transcription settings: P6 rows and S2 sheet', () => {
  it('TranscriptionSection: the Vocabulary row is 56 dp', async () => {
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ models: createFakeModelStore() }}>
          <VocabularySection />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(rowHeight(screen.getByText('Vocabulary'))).toBe(56);
  });
});
