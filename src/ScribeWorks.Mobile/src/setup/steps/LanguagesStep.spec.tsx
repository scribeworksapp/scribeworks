import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ModelState, ModelStore } from '../../core/transcribe/ModelStore';
import { cardItems } from '../../core/setup/cardItems';
import { createFakeSetupStore } from '../../core/setup/fakeSetupStore';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { createFakeUploadSettings } from '../../core/upload/fakeUpload';
import { LanguagesSection } from '../../screens/settings/sections/LanguagesSection';
import { SpeechModelSection } from '../../screens/settings/sections/SpeechModelSection';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { networkAllowed } from '../../upload/deviceEdges';
import { wizardTestIds } from '../WizardFrame';
import { LanguagesStep } from './LanguagesStep';

jest.mock('../../upload/deviceEdges', () => ({ networkAllowed: jest.fn() }));
const network = networkAllowed as jest.Mock;

function storeWith(status: ModelState['status'], ensure = jest.fn()): ModelStore {
  ensure.mockResolvedValue({ id: 'x', files: {} });
  return { ...createFakeModelStore(), state: () => ({ status, progress: 0 }), ensure };
}

function props(mode: 'first' | 'again' = 'first') {
  return { mode, next: jest.fn(), skip: jest.fn(), close: jest.fn() };
}

async function showStep(models: ModelStore, p = props(), extra: Record<string, unknown> = {}) {
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ models, ...extra }}>
        <LanguagesStep {...p} />
        <LanguagesSection />
        <SpeechModelSection />
      </ServicesProvider>
    </ToastProvider>,
  );
  return p;
}

const pressNext = () => fireEvent.press(screen.getByTestId(wizardTestIds.primary));
const phoneLocale = (locale: string) =>
  jest
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({ locale } as Intl.ResolvedDateTimeFormatOptions);

beforeEach(() => {
  network.mockReset();
  phoneLocale('de-DE');
});
afterEach(() => jest.restoreAllMocks());

describe('LanguagesStep', () => {
  it('draws the heading, the language row, the model list and the download switch', async () => {
    await showStep(storeWith('missing'), props('again'));
    expect(screen.getByText('Which languages do you speak in recordings?')).toBeOnTheScreen();
    expect(screen.getByText(/speech model for these/i)).toBeOnTheScreen();
    expect(screen.getByText('Best fit')).toBeOnTheScreen();
    expect(screen.getByText('Download now')).toBeOnTheScreen();
    expect(screen.getByText('On Wi-Fi only · carries on in the background')).toBeOnTheScreen();
  });

  it('LanguagePickedInTheStepShowsInSettings', async () => {
    const models = storeWith('ready');
    await showStep(models, props('again'));
    // Both draw the same row: the one section the step and Settings share.
    await fireEvent.press(screen.getAllByText('Language')[0]);
    await fireEvent.press(screen.getByRole('radio', { name: 'Thai' }));
    expect(models.language()).toBe('th');
    expect(screen.getAllByText('Thai')).toHaveLength(2);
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
    await models.setLanguage('th');
    await showStep(models, props('again'));
    expect(screen.getByRole('radio', { name: 'Parakeet TDT 0.6B' })).toBeDisabled();
    expect(screen.getAllByText('English only · faster').length).toBeGreaterThan(0);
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
    p.next = jest.fn(() => void setup.setStep('languages', 'done'));
    await showStep(models, p, { setup });
    await pressNext();
    await waitFor(() => expect(setup.get().steps.languages).toBe('done'));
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

  it('FirstRunPrePicksThePhoneLanguage', async () => {
    phoneLocale('th-TH');
    const models = storeWith('ready');
    await showStep(models);
    await waitFor(() => expect(models.language()).toBe('th'));
  });

  it('first run leaves Detect when Whisper lacks the phone language', async () => {
    phoneLocale('sv-SE');
    const models = storeWith('ready');
    await showStep(models);
    expect(models.language()).toBe('detect');
  });

  it('again mode never pre-picks', async () => {
    phoneLocale('th-TH');
    const models = storeWith('ready');
    await showStep(models, props('again'));
    expect(models.language()).toBe('detect');
  });

  it('SkipPutsDetectBack', async () => {
    phoneLocale('th-TH');
    const models = storeWith('ready');
    const p = await showStep(models);
    await waitFor(() => expect(models.language()).toBe('th'));
    await fireEvent.press(screen.getByText('Skip'));
    expect(models.language()).toBe('detect');
    expect(p.skip).toHaveBeenCalled();
  });

  it('Skip keeps a language the person changed', async () => {
    phoneLocale('th-TH');
    const models = storeWith('ready');
    await showStep(models);
    await waitFor(() => expect(models.language()).toBe('th'));
    await act(async () => models.setLanguage('fr'));
    await fireEvent.press(screen.getByText('Skip'));
    expect(models.language()).toBe('fr');
  });
});
