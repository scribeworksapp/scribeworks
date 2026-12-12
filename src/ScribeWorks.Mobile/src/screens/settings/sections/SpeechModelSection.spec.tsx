import { act, fireEvent, render, screen, within } from '@testing-library/react-native';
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
    // The pill is one fixed word and the subtitle the bytes done: the percentage shows only in the bar.
    expect(screen.getByText('Downloading')).toBeOnTheScreen();
    expect(screen.getByText('157 of 375 MB')).toBeOnTheScreen();
    expect(screen.queryByText(/42%/)).not.toBeOnTheScreen();
    expect(screen.getByRole('progressbar')).toHaveProp('accessibilityValue', {
      min: 0,
      max: 100,
      now: 42,
    });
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
    expect(screen.getByText('375 MB · many languages')).toBeOnTheScreen();
  });

  it('keeps the grey line to the size and what it covers, and leaves the pill word to the pill', async () => {
    for (const status of ['missing', 'failed', 'ready'] as const) {
      await renderSection(storeWith({ status, progress: 0 }));
      expect(screen.getByText('375 MB · many languages').props.numberOfLines).toBe(1);
    }
  });

  it('says the pill word in the row label', async () => {
    await renderSection(storeWith({ status: 'failed', progress: 0 }));
    expect(
      screen.getByRole('button', {
        name: 'Whisper small, Download failed, 375 MB · many languages',
      }),
    ).toBeOnTheScreen();
  });

  it('puts Change model where Download model was once the model is ready, and it opens the sheet', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    expect(screen.queryByRole('button', { name: 'Download model' })).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Change model' }));
    expect(screen.getByTestId('option-sheet')).toBeOnTheScreen();
  });

  it('has no Change model until the model is ready', async () => {
    await renderSection(storeWith({ status: 'missing', progress: 0 }));
    expect(screen.queryByRole('button', { name: 'Change model' })).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Download model' })).toBeOnTheScreen();
  });
});

describe('transcription settings: P6 rows and S2 sheet', () => {
  it('SettingsDrawsOneModelRowAndTheStepDrawsTheList: one row with the name and a state pill, whole detail', async () => {
    await renderSection(storeWith({ status: 'ready', progress: 1 }));
    expect(screen.getByText('Whisper small')).toBeOnTheScreen();
    expect(screen.getByText('Ready')).toBeOnTheScreen();
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(screen.getByText('375 MB · many languages')).toBeOnTheScreen();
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

describe('speech model suggestions and the missing default language', () => {
  const thaiEnglish = [
    { code: 'th', on: true },
    { code: 'en', on: true },
  ];

  it('adding Thai shows the suggestion row, removing it hides it, and the model never changes', async () => {
    const models = storeWith({ status: 'ready', progress: 1 });
    await models.setLanguages([{ code: 'en', on: true }]);
    await renderSection(models);
    expect(screen.queryByText(/Thai: GigaSpeech/)).toBeNull();
    await act(() =>
      models.setLanguages([
        { code: 'th', on: true },
        { code: 'en', on: true },
      ]),
    );
    expect(screen.getByText('Suggested for Thai: GigaSpeech 2 Thai')).toBeOnTheScreen();
    expect(screen.getByText('157 MB · English words may come out wrong')).toBeOnTheScreen();
    await act(() => models.setLanguages([{ code: 'en', on: true }]));
    expect(screen.queryByText(/^Suggested for Thai/)).toBeNull();
    expect(models.selectedId()).toBe('whisper-small');
  });

  it('See opens the sheet with the rows, the download states and the note', async () => {
    const models = storeWith({ status: 'ready', progress: 1 });
    await models.setLanguages(thaiEnglish);
    await renderSection(models);
    await fireEvent.press(screen.getByRole('button', { name: 'See' }));
    expect(screen.getByText('Speech model')).toBeOnTheScreen();
    expect(
      screen.getByText('A change applies to recordings transcribed from now on.'),
    ).toBeOnTheScreen();
    expect(screen.getAllByText(/^On this phone · knows Thai and English$/).length).toBeGreaterThan(
      0,
    );
    expect(models.selectedId()).toBe('whisper-small');
  });

  it('keeps the capital of a language name in the sheet line', async () => {
    const models = storeWith({ status: 'ready', progress: 1 });
    await models.setLanguages(thaiEnglish);
    await renderSection(models);
    await fireEvent.press(screen.getByRole('button', { name: 'See' }));
    expect(screen.getByText('On this phone · Thai only')).toBeOnTheScreen();
  });

  it('a model without the default language shows the warning, and Use Whisper small clears it', async () => {
    const models = storeWith({ status: 'ready', progress: 1 });
    await models.setLanguages([{ code: 'en', on: true }]);
    await models.select('gigaspeech2-thai');
    await renderSection(models);
    expect(screen.getByText(/GigaSpeech 2 Thai doesn't know English/)).toBeOnTheScreen();
    expect(screen.getByText(/this model writes everything as Thai\./)).toBeOnTheScreen();
    // M7: the row of a one-language model names it, not what it lacks.
    expect(screen.getByText('157 MB · Thai only')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Use Whisper small' }));
    expect(models.selectedId()).toBe('whisper-small');
    expect(screen.queryByTestId('model-missing-default')).toBeNull();
  });

  it('a model that knows several languages says to choose another', async () => {
    const models = storeWith({ status: 'ready', progress: 1 });
    await models.setLanguages([{ code: 'th', on: true }]);
    await models.select('sense-voice-small');
    await renderSection(models);
    expect(
      screen.getByText(/Thai is your default language\. Choose a model that knows it\./),
    ).toBeOnTheScreen();
  });
});
