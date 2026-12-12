import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { ModelState, ModelStore } from '../../core/transcribe/ModelStore';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { LanguagesSection } from '../../screens/settings/sections/LanguagesSection';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { LanguagesStep } from './LanguagesStep';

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
      </ServicesProvider>
    </ToastProvider>,
  );
  return p;
}

const phoneLocale = (locale: string) =>
  jest
    .spyOn(Intl.DateTimeFormat.prototype, 'resolvedOptions')
    .mockReturnValue({ locale } as Intl.ResolvedDateTimeFormatOptions);

beforeEach(() => {
  phoneLocale('de-DE');
});
afterEach(() => jest.restoreAllMocks());

describe('LanguagesStep', () => {
  it('draws the heading and the language row, and nothing about models', async () => {
    await showStep(storeWith('missing'), props('again'));
    expect(screen.getByText('Which languages do you speak in recordings?')).toBeOnTheScreen();
    expect(screen.getByTestId('step-languages')).toBeOnTheScreen();
    expect(screen.queryByText('Download now')).toBeNull();
    expect(screen.queryByText(/speech model for these/i)).toBeNull();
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
