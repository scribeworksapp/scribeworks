import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import type { ModelState, ModelStore } from '../../core/transcribe/ModelStore';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { createFakeSpeakerSettings } from '../../core/speakers/fakeSpeakerSettings';
import { createFakeVocabularyStore } from '../../core/vocabulary/fakeVocabularyStore';
import { ToastProvider } from '../../theme';
import { ServicesProvider } from '../../services/ServicesProvider';
import { TranscriptionSection } from './TranscriptionSection';

// The height of the row a text sits in: the first ancestor whose style sets one.
function rowHeight(element: ReturnType<typeof screen.getByText>): number | undefined {
  for (let node: typeof element | null = element; node; node = node.parent) {
    const height = StyleSheet.flatten(node.props.style as StyleProp<ViewStyle>)?.height;
    if (typeof height === 'number') return height;
  }
  return undefined;
}

function storeWith(state: ModelState): ModelStore {
  return { ...createFakeModelStore(), state: () => state };
}

const renderSection = (models: ModelStore) =>
  render(
    <ToastProvider>
      <ServicesProvider overrides={{ models }}>
        <TranscriptionSection />
      </ServicesProvider>
    </ToastProvider>,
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
      <ToastProvider>
        <ServicesProvider overrides={{ models: createFakeModelStore(), vocabularyStore }}>
          <TranscriptionSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(await screen.findByText('64 words')).toBeOnTheScreen();
    expect(screen.getByText(/synced 2 min ago/)).toBeOnTheScreen();
  });
});

describe('transcription settings: P6 rows and S2 sheet', () => {
  it('TranscriptionSection: two-line rows are 56 dp', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    for (const title of [
      'Model',
      'Find speakers on this phone',
      'Speaker models',
      'Vocabulary',
      'When to transcribe',
    ]) {
      expect(rowHeight(screen.getByText(title))).toBe(56);
    }
  });

  it('TranscriptionSection: Find speakers uses the one-line D15 wording', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    expect(screen.getByText('Off: your server finds them')).toBeOnTheScreen();
  });

  it('TranscriptionSection: the Model sheet sits outside the clipped card', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    await fireEvent.press(screen.getByRole('button', { name: /^Model,/ }));
    expect(screen.getByTestId('option-sheet')).toBeOnTheScreen();
    expect(
      within(screen.getByTestId('section-settings-transcription')).queryByTestId('option-sheet'),
    ).toBeNull();
  });
});

describe('speakers on this phone', () => {
  const renderWith = async (
    speakerModels: ModelStore,
    speakerSettings = createFakeSpeakerSettings(),
  ) => {
    await render(
      <ToastProvider>
        <ServicesProvider
          overrides={{ models: createFakeModelStore(), speakerModels, speakerSettings }}
        >
          <TranscriptionSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    return speakerSettings;
  };

  it('find speakers is on by default and persists a change', async () => {
    const settings = await renderWith(storeWith({ status: 'ready', progress: 1 }));
    const toggle = () => screen.getByRole('switch', { name: 'Find speakers on this phone' });
    expect(toggle()).toBeChecked();
    // Design-driven (SCR-1133): the native Switch is the shared Toggle, which is pressed, not sent a valueChange.
    await fireEvent.press(toggle());
    await waitFor(() => expect(settings.get().onPhone).toBe(false));
    expect(toggle()).not.toBeChecked();
  });

  it('TranscriptionSection: a toggle rolls back with a toast when the save fails', async () => {
    const settings = createFakeSpeakerSettings();
    settings.set = () => Promise.reject(new Error('disk full'));
    await renderWith(storeWith({ status: 'ready', progress: 1 }), settings);
    const toggle = () => screen.getByRole('switch', { name: 'Find speakers on this phone' });

    await fireEvent.press(toggle());

    expect(await screen.findByText("Couldn't save that setting. Try again.")).toBeOnTheScreen();
    expect(toggle()).toBeChecked();
  });

  it('speaker models row is missing, then downloads on press', async () => {
    const ensure = jest.fn().mockResolvedValue({ id: 'x', files: {} });
    await renderWith({ ...storeWith({ status: 'missing', progress: 0 }), ensure });
    expect(screen.getByText(/Not downloaded · 375 MB/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Download speaker models' }));
    expect(ensure).toHaveBeenCalledTimes(1);
  });

  it('speaker models row shows progress and cancels', async () => {
    const cancel = jest.fn();
    await renderWith({ ...storeWith({ status: 'downloading', progress: 0.4 }), cancel });
    expect(screen.getByText('Downloading 40% of 375 MB')).toBeOnTheScreen();
    expect(screen.getByRole('progressbar', { name: 'Speaker models download' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Cancel speaker models download' }));
    expect(cancel).toHaveBeenCalledTimes(1);
  });

  it('speaker models row says ready', async () => {
    await renderWith(storeWith({ status: 'ready', progress: 1 }));
    expect(screen.getByText('On this phone · 375 MB')).toBeOnTheScreen();
    expect(screen.getByText('Ready')).toBeOnTheScreen();
  });

  it('speaker models row shows a failed download with its error', async () => {
    const ensure = jest.fn().mockRejectedValue(new Error('Checksum did not match'));
    await renderWith({ ...storeWith({ status: 'failed', progress: 0 }), ensure });
    expect(screen.getByText('Download failed · 375 MB')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Download speaker models' }));
    expect(await screen.findByText('Checksum did not match')).toBeOnTheScreen();
  });

  it('voice-profile-row sits after the Find speakers switch', async () => {
    await renderSection(createFakeModelStore());
    const section = screen.getByTestId('section-settings-transcription');
    const names = (node: unknown): string[] => {
      const n = node as { props?: Record<string, unknown>; children?: unknown[] };
      const own = [n.props?.testID, n.props?.accessibilityLabel].filter(
        (v): v is string => typeof v === 'string',
      );
      return [...own, ...(n.children ?? []).flatMap(names)];
    };
    const order = names(section);
    expect(order).toContain('voice-profile-row');
    expect(order.indexOf('voice-profile-row')).toBeGreaterThan(
      order.indexOf('Find speakers on this phone'),
    );
  });
});
