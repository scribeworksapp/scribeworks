import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ModelState, ModelStore } from '../../core/transcribe/ModelStore';
import { cardItems } from '../../core/setup/cardItems';
import { createFakeSetupStore } from '../../core/setup/fakeSetupStore';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { createFakeUploadSettings } from '../../core/upload/fakeUpload';
import { SpeechModelSection } from '../../screens/settings/sections/SpeechModelSection';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { networkAllowed } from '../../upload/deviceEdges';
import { wizardTestIds } from '../WizardFrame';
import { SpeechModelStep } from './SpeechModelStep';

jest.mock('../../upload/deviceEdges', () => ({ networkAllowed: jest.fn() }));
const network = networkAllowed as jest.Mock;

function storeWith(status: ModelState['status'], ensure = jest.fn()): ModelStore {
  ensure.mockResolvedValue({ id: 'x', files: {} });
  return { ...createFakeModelStore(), state: () => ({ status, progress: 0 }), ensure };
}

const thaiEnglish = [
  { code: 'th', on: true },
  { code: 'en', on: true },
];
const onlyThai = [{ code: 'th', on: true }];

function props(mode: 'first' | 'again' = 'first') {
  return { mode, next: jest.fn(), skip: jest.fn(), close: jest.fn() };
}

async function showStep(models: ModelStore, p = props(), extra: Record<string, unknown> = {}) {
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ models, ...extra }}>
        <SpeechModelStep {...p} />
        <SpeechModelSection />
      </ServicesProvider>
    </ToastProvider>,
  );
  return p;
}

const pressNext = () => fireEvent.press(screen.getByTestId(wizardTestIds.primary));
beforeEach(() => {
  network.mockReset();
});
afterEach(() => jest.restoreAllMocks());

describe('SpeechModelStep', () => {
  it('draws the heading, the model list and the download switch', async () => {
    await showStep(storeWith('missing'), props('again'));
    expect(screen.getByTestId('step-speech-model')).toBeOnTheScreen();
    expect(screen.getByText('Which speech model should this phone use?')).toBeOnTheScreen();
    expect(screen.getByText('Best fit')).toBeOnTheScreen();
    expect(screen.getByText('Download now')).toBeOnTheScreen();
    expect(screen.getByText('On Wi-Fi only · carries on in the background')).toBeOnTheScreen();
    expect(screen.queryByText('Which languages do you speak in recordings?')).toBeNull();
  });

  it('ModelPickedInSettingsShowsInTheStep', async () => {
    const models = storeWith('ready');
    await showStep(models, props('again'));
    await fireEvent.press(screen.getByRole('button', { name: /^Whisper small,/ }));
    // The sheet's option is drawn after the step's list.
    const options = screen.getAllByRole('radio', { name: 'Parakeet TDT 0.6B' });
    await fireEvent.press(options[options.length - 1]);
    expect(models.selectedId()).toBe('parakeet-tdt-0.6b-int8');
    expect(
      screen.getAllByRole('radio', { name: 'Parakeet TDT 0.6B', selected: true }).length,
    ).toBeGreaterThan(0);
  });

  it('SettingsDrawsOneModelRowAndTheStepDrawsTheList', async () => {
    const models = storeWith('ready');
    await showStep(models, props('again'));
    // The step's list has two radios; Settings' section has one button row.
    expect(screen.getAllByRole('radio', { name: /Whisper small|Parakeet TDT 0.6B/ })).toHaveLength(
      2,
    );
    expect(screen.getAllByRole('button', { name: /^Whisper small,/ })).toHaveLength(1);
  });

  it('ParakeetIsGreyedForANonEnglishLanguage', async () => {
    const models = storeWith('ready');
    await models.setLanguages([{ code: 'th', on: true }]);
    await showStep(models, props('again'));
    expect(screen.getByRole('radio', { name: 'Parakeet TDT 0.6B' })).toBeDisabled();
    expect(screen.getAllByText("Doesn't know Thai").length).toBeGreaterThan(0);
  });

  it('NextStartsTheDownloadOnWifi', async () => {
    network.mockResolvedValue(true);
    const ensure = jest.fn();
    const p = await showStep(storeWith('missing', ensure), props('again'));
    await pressNext();
    await waitFor(() => expect(p.next).toHaveBeenCalled());
    expect(network).toHaveBeenCalledWith(false);
    expect(ensure).toHaveBeenCalledWith('whisper-small', expect.anything(), expect.anything());
  });

  it('NextWaitsOnMobileDataWhenNotAllowed', async () => {
    network.mockResolvedValue(false);
    const ensure = jest.fn();
    const p = await showStep(storeWith('missing', ensure), props('again'));
    await pressNext();
    await waitFor(() => expect(p.next).toHaveBeenCalled());
    expect(ensure).not.toHaveBeenCalled();
  });

  it('Next with the switch off starts nothing', async () => {
    network.mockResolvedValue(true);
    const ensure = jest.fn();
    const p = await showStep(storeWith('missing', ensure), props('again'));
    await fireEvent.press(screen.getByRole('switch', { name: 'Download now' }));
    await pressNext();
    await waitFor(() => expect(p.next).toHaveBeenCalled());
    expect(ensure).not.toHaveBeenCalled();
  });

  it('NextWithoutADownloadLeavesTheModelOnTheCard', async () => {
    network.mockResolvedValue(false);
    const models = storeWith('missing');
    const setup = createFakeSetupStore({ seen: true, steps: { welcome: 'done' } });
    const p = props('again');
    p.next = jest.fn(() => void setup.setStep('speech-model', 'done'));
    await showStep(models, p, { setup });
    await pressNext();
    await waitFor(() => expect(setup.get().steps['speech-model']).toBe('done'));
    const facts = {
      isAdmin: false,
      platform: 'android' as const,
      modelReady: false,
      modelFailed: false,
      modelMissing: models.state(models.selectedId()).status === 'missing',
      micAllowed: true,
      languageSet: true,
      adminSteps: null,
    };
    expect(cardItems(setup.get(), facts)[0]).toEqual({ step: 'model-retry', recommended: true });
  });

  it('mobile data allowed in the upload settings is passed to the network check', async () => {
    network.mockResolvedValue(true);
    const uploadSettings = createFakeUploadSettings();
    await uploadSettings.set({ useMobileData: true });
    const p = await showStep(storeWith('missing'), props('again'), { uploadSettings });
    await pressNext();
    await waitFor(() => expect(p.next).toHaveBeenCalled());
    expect(network).toHaveBeenCalledWith(true);
  });

  it('ModelDownloadStillFetchesSpeakerModels: Next also fetches the missing speaker models', async () => {
    network.mockResolvedValue(true);
    const speakerEnsure = jest.fn();
    const p = await showStep(storeWith('missing'), props('again'), {
      speakerModels: storeWith('missing', speakerEnsure),
    });
    await pressNext();
    await waitFor(() => expect(p.next).toHaveBeenCalled());
    expect(speakerEnsure).toHaveBeenCalledTimes(1);
  });
});

describe('SpeechModelStep: models that fit the languages', () => {
  it('Thai then English: Whisper small is Best fit and the Thai model is suggested with its warning', async () => {
    const models = storeWith('ready');
    await models.setLanguages(thaiEnglish);
    await showStep(models, props('again'));
    expect(screen.getAllByText('Best fit')).toHaveLength(1);
    expect(screen.getAllByText('Suggested for Thai').length).toBeGreaterThan(0);
    expect(screen.getAllByText('English words may come out wrong').length).toBeGreaterThan(0);
    expect(models.selectedId()).toBe('whisper-small');
  });

  it('only Thai: the Thai model is picked when the step opens', async () => {
    const models = storeWith('missing');
    await models.setLanguages(onlyThai);
    await showStep(models, props('first'));
    await waitFor(() => expect(models.selectedId()).toBe('gigaspeech2-thai'));
  });

  it('only Thai: a choice made before is kept', async () => {
    const models = storeWith('missing');
    await models.setLanguages(onlyThai);
    const setup = createFakeSetupStore({ seen: true, steps: { 'speech-model': 'skipped' } });
    await showStep(models, props('again'), { setup });
    expect(models.selectedId()).toBe('whisper-small');
  });

  it('Next with the switch on starts the picked model', async () => {
    network.mockResolvedValue(true);
    const ensure = jest.fn();
    const models = storeWith('missing', ensure);
    await models.setLanguages(onlyThai);
    const p = await showStep(models, props('first'));
    await waitFor(() => expect(models.selectedId()).toBe('gigaspeech2-thai'));
    await pressNext();
    await waitFor(() => expect(p.next).toHaveBeenCalled());
    expect(ensure).toHaveBeenCalledWith('gigaspeech2-thai', expect.anything(), expect.anything());
  });

  it('with no network Next goes on and nothing downloads', async () => {
    network.mockResolvedValue(false);
    const ensure = jest.fn();
    const p = await showStep(storeWith('missing', ensure), props('first'));
    await pressNext();
    await waitFor(() => expect(p.next).toHaveBeenCalled());
    expect(ensure).not.toHaveBeenCalled();
  });

  it('a disabled row can not be picked by touch or by accessibility action', async () => {
    const models = storeWith('ready');
    await models.setLanguages(onlyThai);
    const setup = createFakeSetupStore({ seen: true, steps: { 'speech-model': 'done' } });
    await showStep(models, props('again'), { setup });
    const row = screen.getAllByRole('radio', { name: 'Parakeet TDT 0.6B' })[0];
    expect(row).toBeDisabled();
    await fireEvent.press(row);
    expect(models.selectedId()).toBe('whisper-small');
    expect(row.props.accessibilityState).toMatchObject({ disabled: true });
  });

  it('Skip puts back the model that was selected before the step opened', async () => {
    const models = storeWith('missing');
    await models.setLanguages(onlyThai);
    const p = await showStep(models, props('first'));
    await waitFor(() => expect(models.selectedId()).toBe('gigaspeech2-thai'));
    await fireEvent.press(screen.getByTestId(wizardTestIds.secondary));
    await waitFor(() => expect(p.skip).toHaveBeenCalled());
    expect(models.selectedId()).toBe('whisper-small');
  });

  it('a downloaded model is not swapped when the step opens', async () => {
    const models = storeWith('ready');
    await models.setLanguages(onlyThai);
    await showStep(models, props('first'));
    expect(models.selectedId()).toBe('whisper-small');
  });
});
