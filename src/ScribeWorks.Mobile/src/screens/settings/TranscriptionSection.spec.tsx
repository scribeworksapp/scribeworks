import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { ModelState, ModelStore } from '../../core/transcribe/ModelStore';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { createFakeVocabularyStore } from '../../core/vocabulary/fakeVocabularyStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { TranscriptionSection } from './TranscriptionSection';

function storeWith(state: ModelState): ModelStore {
  return { ...createFakeModelStore(), state: () => state };
}

const renderSection = (models: ModelStore) =>
  render(
    <ServicesProvider overrides={{ models }}>
      <TranscriptionSection />
    </ServicesProvider>,
  );

describe('transcription settings', () => {
  it('shows download progress', async () => {
    await renderSection(storeWith({ status: 'downloading', progress: 0.42 }));
    expect(screen.getByText(/Downloading 42%/)).toBeOnTheScreen();
    expect(screen.getByRole('progressbar')).toBeOnTheScreen();
  });

  it('cancels a download in progress', async () => {
    const cancel = jest.fn();
    await renderSection({
      ...storeWith({ status: 'downloading', progress: 0.42 }),
      cancel,
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel download' }));
    expect(cancel).toHaveBeenCalledWith('whisper-small');
  });

  it('shows no Cancel unless a download is running', async () => {
    await renderSection(storeWith({ status: 'missing', progress: 0 }));
    expect(screen.queryByRole('button', { name: 'Cancel download' })).not.toBeOnTheScreen();
  });

  it('shows the ready state and the battery rule', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    expect(screen.getByText(/On this phone · 375 MB · multilingual/)).toBeOnTheScreen();
    expect(screen.getByText('Pauses below 20% battery unless charging')).toBeOnTheScreen();
  });

  it('language picker only for Whisper', async () => {
    const models = createFakeModelStore();
    await renderSection(models);
    expect(screen.getByText('Language')).toBeOnTheScreen();
    expect(screen.getByText('Detect')).toBeOnTheScreen();

    await act(async () => {
      await models.select('parakeet-tdt-0.6b-int8');
    });
    expect(screen.queryByText('Language')).not.toBeOnTheScreen();
    expect(screen.getByText('Parakeet TDT 0.6B')).toBeOnTheScreen();
  });

  it('picks a language', async () => {
    const models = createFakeModelStore();
    await renderSection(models);
    await fireEvent.press(screen.getByText('Language'));
    await fireEvent.press(screen.getByText('Thai'));
    expect(models.language()).toBe('th');
  });

  it('opens the language picker on press, marks the current option and closes on pick', async () => {
    const models = createFakeModelStore();
    await renderSection(models);
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    await fireEvent.press(screen.getByText('Language'));
    expect(screen.getAllByRole('radio').length).toBeGreaterThan(1);
    expect(screen.getByRole('radio', { name: 'Detect', selected: true })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Thai' }));
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByText('Thai')).toBeOnTheScreen();
  });

  it('shows the vocabulary count and when it synced', async () => {
    const vocabularyStore = createFakeVocabularyStore({
      stamp: 's',
      syncedAt: new Date(Date.now() - 2 * 60000).toISOString(),
      hotwords: [],
      counts: { all: 64, mine: 23, server: 41 },
      rows: [],
    });
    await render(
      <ServicesProvider overrides={{ models: createFakeModelStore(), vocabularyStore }}>
        <TranscriptionSection />
      </ServicesProvider>,
    );
    expect(await screen.findByText('64 words')).toBeOnTheScreen();
    expect(screen.getByText(/synced 2 min ago/)).toBeOnTheScreen();
  });
});
