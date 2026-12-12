import { fireEvent, render, screen, within } from '@testing-library/react-native';
import type { ModelState, ModelStore } from '../../../core/transcribe/ModelStore';
import { createFakeModelStore } from '../../../core/transcribe/fakeTranscribe';
import { ToastProvider } from '../../../theme';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { SpeechModelSection } from './SpeechModelSection';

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
    expect(screen.getAllByText(/Downloading 42%/).length).toBeGreaterThan(0);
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
    expect(screen.getByText('Ready')).toBeOnTheScreen();
    expect(screen.getByText(/On this phone · 375 MB · covers many languages/)).toBeOnTheScreen();
  });
});

describe('transcription settings: P6 rows and S2 sheet', () => {
  it('SettingsDrawsOneModelRowAndTheStepDrawsTheList: one row with the name and a state pill, whole detail', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    expect(screen.getByText('Whisper small')).toBeOnTheScreen();
    expect(screen.getByText('Ready')).toBeOnTheScreen();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByText(/On this phone/).props.numberOfLines).toBeUndefined();
  });

  it('shows a Not downloaded pill', async () => {
    await renderSection(storeWith({ status: 'missing', progress: 0 }));
    expect(screen.getByText('Not downloaded')).toBeOnTheScreen();
  });

  it('shows a Download failed pill', async () => {
    await renderSection(storeWith({ status: 'failed', progress: 0 }));
    expect(screen.getByText('Download failed')).toBeOnTheScreen();
  });

  it('TranscriptionSection: the Model sheet sits outside the clipped card', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    await fireEvent.press(screen.getByRole('button', { name: /^Whisper small,/ }));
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
