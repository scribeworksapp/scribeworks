import { fireEvent, render, screen, within } from '@testing-library/react-native';
import { StyleSheet, type StyleProp, type ViewStyle } from 'react-native';
import type { ModelState, ModelStore } from '../../../core/transcribe/ModelStore';
import { createFakeModelStore } from '../../../core/transcribe/fakeTranscribe';
import { ToastProvider } from '../../../theme';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { SpeechModelSection } from './SpeechModelSection';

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

const renderSection = (models: ModelStore, extra: Record<string, unknown> = {}) =>
  render(
    <ToastProvider>
      <ServicesProvider overrides={{ models, ...extra }}>
        <SpeechModelSection />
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

  it('shows the ready state', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    expect(screen.getByText(/On this phone · 375 MB · multilingual/)).toBeOnTheScreen();
  });
});

describe('transcription settings: P6 rows and S2 sheet', () => {
  it('TranscriptionSection: the Model row is 56 dp', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    expect(rowHeight(screen.getByText('Model'))).toBe(56);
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

describe('ModelDownloadStillFetchesSpeakerModels', () => {
  it('ModelDownloadStillFetchesSpeakerModels: Download model also fetches the missing speaker models', async () => {
    const ensure = jest.fn().mockResolvedValue({ id: 'x', files: {} });
    const speakerEnsure = jest.fn().mockResolvedValue({ id: 'y', files: {} });
    await renderSection(
      { ...storeWith({ status: 'missing', progress: 0 }), ensure },
      {
        speakerModels: { ...storeWith({ status: 'missing', progress: 0 }), ensure: speakerEnsure },
      },
    );
    await fireEvent.press(screen.getByRole('button', { name: 'Download model' }));
    expect(ensure).toHaveBeenCalledTimes(1);
    expect(speakerEnsure).toHaveBeenCalledTimes(1);
  });

  it('ModelDownloadStillFetchesSpeakerModels: ready speaker models are not fetched again', async () => {
    const speakerEnsure = jest.fn().mockResolvedValue({ id: 'y', files: {} });
    await renderSection(storeWith({ status: 'missing', progress: 0 }), {
      speakerModels: { ...storeWith({ status: 'ready', progress: 1 }), ensure: speakerEnsure },
    });
    await fireEvent.press(screen.getByRole('button', { name: 'Download model' }));
    expect(speakerEnsure).not.toHaveBeenCalled();
  });
});
