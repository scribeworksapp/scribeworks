import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakePermissions } from '../../core/permissions/fakePermissions';
import { createFakeSetupStore } from '../../core/setup/fakeSetupStore';
import type { SetupState } from '../../core/setup/types';
import type { ModelStore } from '../../core/transcribe/ModelStore';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { ServicesProvider } from '../../services/ServicesProvider';
import type { Services } from '../../services/Services';
import { FinishSetupCard } from './FinishSetupCard';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

// A full run of the wizard that left the four optional steps.
const optionalLeft: Partial<SetupState> = {
  steps: {
    welcome: 'done',
    languages: 'done',
    'speech-model': 'done',
    permissions: 'done',
    upload: 'done',
    done: 'done',
  },
};

async function renderCard(initial: Partial<SetupState>, overrides: Partial<Services> = {}) {
  const setup = createFakeSetupStore(initial);
  await render(
    <ServicesProvider overrides={{ setup, ...overrides }}>
      <FinishSetupCard />
    </ServicesProvider>,
  );
  return setup;
}

const failedModels = (): { models: ModelStore; ensure: jest.Mock } => {
  const base = createFakeModelStore();
  const ensure = jest.fn(async (id: string) => ({ id, engine: 'whisper' as const, files: {} }));
  return {
    models: { ...base, state: () => ({ status: 'failed', progress: 0 }), ensure },
    ensure,
  };
};

describe('FinishSetupCard', () => {
  it('CardListsItsItemsWithRecommendedTags', async () => {
    await renderCard({
      ...optionalLeft,
      steps: { ...optionalLeft.steps, upload: 'skipped', cleanup: 'done' },
    });
    expect(screen.getByText('Finish setting up')).toBeOnTheScreen();
    expect(screen.getByText('Optional · about 2 minutes each')).toBeOnTheScreen();
    // The skipped core step is recommended and goes first; the optional ones carry no tag.
    expect(screen.getByTestId('finish-setup-item-upload')).toHaveTextContent(/Recommended/);
    expect(screen.getByTestId('finish-setup-item-speakers')).not.toHaveTextContent(/Recommended/);
    expect(screen.getByText('Vocabulary')).toBeOnTheScreen();
    expect(screen.getByText('Quick start')).toBeOnTheScreen();
    expect(screen.queryByTestId('finish-setup-item-cleanup')).toBeNull();
  });

  it('LanguagesAndSpeechModelAreTwoRowsThatOpenTheirOwnSteps', async () => {
    await renderCard({
      steps: {
        welcome: 'done',
        languages: 'skipped',
        'speech-model': 'skipped',
        permissions: 'done',
        upload: 'done',
        done: 'done',
      },
    });
    const languages = screen.getByTestId('finish-setup-item-languages');
    expect(languages).toHaveTextContent(/Languages/);
    expect(languages).toHaveTextContent(/The ones you speak in recordings/);
    const model = screen.getByTestId('finish-setup-item-speech-model');
    expect(model).toHaveTextContent(/Speech model/);
    expect(model).toHaveTextContent(/Pick one that fits your languages/);
    expect(screen.queryByText('Language and speech model')).toBeNull();
    await fireEvent.press(languages);
    expect(mockPush).toHaveBeenLastCalledWith('/setup?step=languages&mode=single');
    await fireEvent.press(model);
    expect(mockPush).toHaveBeenLastCalledWith('/setup?step=speech-model&mode=single');
  });

  it('NothingWhenThereAreNoItems', async () => {
    await renderCard({}, { models: createFakeModelStore() });
    expect(screen.queryByText('Finish setting up')).toBeNull();
  });

  it('NothingWhenDismissed', async () => {
    await renderCard({ ...optionalLeft, cardDismissed: true });
    expect(screen.queryByText('Finish setting up')).toBeNull();
  });

  it('DismissHidesTheCard', async () => {
    const setup = await renderCard(optionalLeft);
    await fireEvent.press(screen.getByLabelText('Dismiss'));
    expect(setup.get().cardDismissed).toBe(true);
    expect(screen.queryByText('Finish setting up')).toBeNull();
  });

  it('EachItemOpensItsStep', async () => {
    await renderCard(optionalLeft);
    await fireEvent.press(screen.getByTestId('finish-setup-item-vocabulary'));
    expect(mockPush).toHaveBeenCalledWith('/setup?step=vocabulary&mode=single');
    await fireEvent.press(screen.getByTestId('finish-setup-item-quick-start'));
    expect(mockPush).toHaveBeenLastCalledWith('/setup?step=quick-start&mode=single');
  });

  it('RetryRestartsTheModelDownload', async () => {
    const { models, ensure } = failedModels();
    await renderCard(optionalLeft, { models, permissions: createFakePermissions() });
    expect(screen.getByTestId('finish-setup-item-model-retry')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('Retry'));
    expect(ensure).toHaveBeenCalledWith(
      models.selectedId(),
      expect.any(Function),
      expect.anything(),
    );
    expect(mockPush).not.toHaveBeenCalledWith(expect.stringContaining('model-retry'));
  });

  it('AMissingModelOffersDownload', async () => {
    const base = createFakeModelStore();
    const ensure = jest.fn(async (id: string) => ({ id, engine: 'whisper' as const, files: {} }));
    const models: ModelStore = {
      ...base,
      state: () => ({ status: 'missing', progress: 0 }),
      ensure,
    };
    await renderCard(optionalLeft, { models, permissions: createFakePermissions() });
    const row = screen.getByTestId('finish-setup-item-model-retry');
    expect(row).toHaveTextContent(/Not downloaded yet\. Transcripts wait for it\./);
    expect(screen.queryByLabelText('Retry')).toBeNull();
    await fireEvent.press(screen.getByLabelText('Download'));
    expect(ensure).toHaveBeenCalledWith(
      models.selectedId(),
      expect.any(Function),
      expect.anything(),
    );
  });
});
