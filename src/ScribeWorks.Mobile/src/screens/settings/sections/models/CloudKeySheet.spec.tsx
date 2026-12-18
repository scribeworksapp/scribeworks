import { fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';
import { createFakeAiApi } from '../../../../core/ai/fakeAiApi';
import { languages } from '../../../../core/languages/languages';
import { createFakeCloudKeyStore } from '../../../../core/transcribe/fakeCloudKeyStore';
import { createFakeModelStore } from '../../../../core/transcribe/fakeTranscribe';
import type { ModelInfo, ModelStore } from '../../../../core/transcribe/ModelStore';
import { ServicesProvider } from '../../../../services/ServicesProvider';
import { ToastProvider } from '../../../../theme';
import { SpeechModelSection } from '../SpeechModelSection';
import { CloudKeySheet } from './CloudKeySheet';
import { ModelSheet } from './ModelSheet';

const cloudModel: ModelInfo = {
  id: 'openrouter-whisper-large-v3',
  name: 'Whisper large v3 on OpenRouter',
  shortName: 'Whisper large v3',
  sizeLabel: 'Cloud',
  engine: 'openrouter',
  remoteModel: 'openai/whisper-large-v3',
  languages: languages.map((language) => language.code),
};

const serverModel: ModelInfo = {
  id: 'server-transcription',
  name: "Your server's speech model",
  shortName: 'Your server',
  sizeLabel: 'Server',
  engine: 'server',
  languages: languages.map((language) => language.code),
};

// The fake store with the cloud model after the four downloaded ones, as the real store lists them.
function storeWithCloud(selected?: string): ModelStore {
  const base = createFakeModelStore();
  const store: ModelStore = { ...base, catalog: () => [...base.catalog(), cloudModel] };
  if (selected) void store.select(selected);
  return store;
}

const wrap = (node: React.ReactNode, services: Record<string, unknown>) =>
  render(
    <ToastProvider>
      <ServicesProvider overrides={services}>{node}</ServicesProvider>
    </ToastProvider>,
  );

describe('CloudKeySheet', () => {
  it('says the audio leaves the phone before it asks for a key', async () => {
    await wrap(<CloudKeySheet open onClose={jest.fn()} />, {
      models: storeWithCloud(),
      cloudKey: createFakeCloudKeyStore(),
    });
    expect(screen.getByText(/audio is sent from this phone to OpenRouter/)).toBeOnTheScreen();
    expect(screen.getByText(/goes only to OpenRouter/)).toBeOnTheScreen();
  });

  it('keeps the button off until there is a key', async () => {
    await wrap(<CloudKeySheet open onClose={jest.fn()} />, {
      models: storeWithCloud(),
      cloudKey: createFakeCloudKeyStore(),
    });
    expect(screen.getByRole('button', { name: 'Send audio to OpenRouter' })).toBeDisabled();
    await fireEvent.changeText(screen.getByLabelText('OpenRouter key'), '   ');
    expect(screen.getByRole('button', { name: 'Send audio to OpenRouter' })).toBeDisabled();
  });

  it('saves the trimmed key, chooses the cloud model and closes', async () => {
    const cloudKey = createFakeCloudKeyStore();
    const models = storeWithCloud();
    const onClose = jest.fn();
    await wrap(<CloudKeySheet open onClose={onClose} />, { models, cloudKey });
    await fireEvent.changeText(screen.getByLabelText('OpenRouter key'), '  sk-or-v1-abc ');
    await fireEvent.press(screen.getByRole('button', { name: 'Send audio to OpenRouter' }));
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(await cloudKey.load()).toBe('sk-or-v1-abc');
    expect(models.selectedId()).toBe('openrouter-whisper-large-v3');
  });

  it('offers to replace or remove a saved key, and removing it returns to a downloaded model', async () => {
    const cloudKey = createFakeCloudKeyStore('sk-or-v1-old');
    const models = storeWithCloud('openrouter-whisper-large-v3');
    const onClose = jest.fn();
    await wrap(<CloudKeySheet open onClose={onClose} />, { models, cloudKey });
    await screen.findByRole('button', { name: 'Remove key and stop sending audio' });
    expect(screen.getByRole('button', { name: 'Save key and use OpenRouter' })).toBeOnTheScreen();
    await fireEvent.press(
      screen.getByRole('button', { name: 'Remove key and stop sending audio' }),
    );
    await waitFor(() => expect(onClose).toHaveBeenCalled());
    expect(await cloudKey.load()).toBeNull();
    expect(models.selectedId()).toBe('whisper-small');
  });

  it('shows a refusal under the field and stays open when the key cannot be saved', async () => {
    const cloudKey = {
      ...createFakeCloudKeyStore(),
      save: jest.fn().mockRejectedValue(new Error('keychain')),
    };
    const onClose = jest.fn();
    await wrap(<CloudKeySheet open onClose={onClose} />, { models: storeWithCloud(), cloudKey });
    await fireEvent.changeText(screen.getByLabelText('OpenRouter key'), 'sk-or-v1-abc');
    await fireEvent.press(screen.getByRole('button', { name: 'Send audio to OpenRouter' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(/couldn't be saved/);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('Settings › Speech model with OpenRouter', () => {
  it('shows a Cloud pill, no download and a way to change the key', async () => {
    await wrap(<SpeechModelSection />, {
      models: storeWithCloud('openrouter-whisper-large-v3'),
      cloudKey: createFakeCloudKeyStore('sk-or-v1-abc'),
    });
    expect(screen.getByText('Whisper large v3 on OpenRouter')).toBeOnTheScreen();
    expect(screen.getByText('Cloud')).toBeOnTheScreen();
    expect(screen.getByText('Cloud · many languages')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Download model' })).not.toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'OpenRouter key' })).toBeOnTheScreen();
  });

  it('shows no key button for a downloaded model', async () => {
    await wrap(<SpeechModelSection />, {
      models: storeWithCloud(),
      cloudKey: createFakeCloudKeyStore(),
    });
    expect(screen.queryByRole('button', { name: 'OpenRouter key' })).not.toBeOnTheScreen();
  });
});

describe('ModelSheet with OpenRouter', () => {
  it('lists the cloud model with where the audio goes', async () => {
    await wrap(<ModelSheet open onClose={jest.fn()} />, {
      models: storeWithCloud(),
      cloudKey: createFakeCloudKeyStore(),
    });
    expect(screen.getByRole('radio', { name: 'Whisper large v3 on OpenRouter' })).toBeOnTheScreen();
    expect(screen.getByText(/Sends audio to OpenRouter · /)).toBeOnTheScreen();
  });

  it('asks for a key instead of choosing the cloud model when none is saved', async () => {
    const models = storeWithCloud();
    await wrap(<ModelSheet open onClose={jest.fn()} />, {
      models,
      cloudKey: createFakeCloudKeyStore(),
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'Whisper large v3 on OpenRouter' }));
    expect(await screen.findByText('Transcribe with OpenRouter')).toBeOnTheScreen();
    // Not inside the model sheet: presenting a sheet from within another one hides both on a phone.
    expect(
      within(screen.getByTestId('option-sheet')).queryByText('Transcribe with OpenRouter'),
    ).not.toBeOnTheScreen();
    expect(models.selectedId()).toBe('whisper-small');
  });

  it('chooses the cloud model straight away when a key is saved', async () => {
    const models = storeWithCloud();
    const onClose = jest.fn();
    await wrap(<ModelSheet open onClose={onClose} />, {
      models,
      cloudKey: createFakeCloudKeyStore('sk-or-v1-abc'),
    });
    await fireEvent.press(screen.getByRole('radio', { name: 'Whisper large v3 on OpenRouter' }));
    await waitFor(() => expect(models.selectedId()).toBe('openrouter-whisper-large-v3'));
    expect(onClose).toHaveBeenCalled();
  });
});

describe('ModelSheet with the server transcribing', () => {
  const storeWithServer = (): ModelStore => {
    const base = createFakeModelStore();
    return { ...base, catalog: () => [...base.catalog(), cloudModel, serverModel] };
  };
  // The fake server's Settings › AI, with a model on the Transcription task or without one.
  const aiWith = (transcriptionModel: boolean) => {
    const ai = createFakeAiApi();
    const real = ai.getAiSettings.bind(ai);
    ai.getAiSettings = async () => {
      const view = await real();
      const [first] = view.tasks;
      return {
        ...view,
        tasks: [
          ...view.tasks,
          {
            ...first,
            task: 'transcription',
            taskLabel: 'Transcription',
            usesDefault: false,
            model: transcriptionModel ? first.model : null,
          },
        ],
      };
    };
    return ai;
  };

  it('lists the server model with where the audio goes', async () => {
    await wrap(<ModelSheet open onClose={jest.fn()} />, {
      models: storeWithServer(),
      cloudKey: createFakeCloudKeyStore(),
      ai: aiWith(true),
    });
    expect(screen.getByRole('radio', { name: "Your server's speech model" })).toBeOnTheScreen();
    expect(screen.getByText(/Sends audio to your server · /)).toBeOnTheScreen();
  });

  it('chooses it, with no key, when the server has a speech model', async () => {
    const models = storeWithServer();
    const onClose = jest.fn();
    await wrap(<ModelSheet open onClose={onClose} />, {
      models,
      cloudKey: createFakeCloudKeyStore(),
      ai: aiWith(true),
    });
    await fireEvent.press(screen.getByRole('radio', { name: "Your server's speech model" }));
    await waitFor(() => expect(models.selectedId()).toBe('server-transcription'));
    expect(onClose).toHaveBeenCalled();
  });

  it('stays open and says an admin must pick one when the server has no speech model', async () => {
    const models = storeWithServer();
    const onClose = jest.fn();
    await wrap(<ModelSheet open onClose={onClose} />, {
      models,
      cloudKey: createFakeCloudKeyStore(),
      ai: aiWith(false),
    });
    await fireEvent.press(screen.getByRole('radio', { name: "Your server's speech model" }));
    expect(await screen.findByTestId('model-sheet-notice')).toHaveTextContent(
      /no speech model yet\. An admin sets one in Settings › AI/,
    );
    expect(models.selectedId()).toBe('whisper-small');
    expect(onClose).not.toHaveBeenCalled();
  });

  it('says so, and stays put, when the server cannot be asked', async () => {
    const models = storeWithServer();
    const ai = createFakeAiApi();
    ai.getAiSettings = async () => {
      throw new Error('offline');
    };
    await wrap(<ModelSheet open onClose={jest.fn()} />, {
      models,
      cloudKey: createFakeCloudKeyStore(),
      ai,
    });
    await fireEvent.press(screen.getByRole('radio', { name: "Your server's speech model" }));
    expect(await screen.findByTestId('model-sheet-notice')).toHaveTextContent(
      /Couldn't ask your server/,
    );
    expect(models.selectedId()).toBe('whisper-small');
  });
});

describe('Settings › Speech model with the server transcribing', () => {
  it('shows a Server pill and no key button', async () => {
    const base = createFakeModelStore();
    const models: ModelStore = { ...base, catalog: () => [...base.catalog(), serverModel] };
    void models.select('server-transcription');
    await wrap(<SpeechModelSection />, { models, cloudKey: createFakeCloudKeyStore() });
    expect(screen.getByText("Your server's speech model")).toBeOnTheScreen();
    expect(screen.getByText('Server')).toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'OpenRouter key' })).not.toBeOnTheScreen();
    expect(screen.queryByRole('button', { name: 'Download model' })).not.toBeOnTheScreen();
  });
});
