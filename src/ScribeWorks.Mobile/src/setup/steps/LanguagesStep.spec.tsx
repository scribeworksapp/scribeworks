import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import type { LanguageList } from '../../core/languages/list';
import type { ModelStore } from '../../core/transcribe/ModelStore';
import { createFakeModelStore } from '../../core/transcribe/fakeTranscribe';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { LanguagesStep } from './LanguagesStep';

const props = (mode: 'first' | 'again' = 'first') => ({
  mode,
  next: jest.fn(),
  skip: jest.fn(),
  close: jest.fn(),
});

async function showStep(list: LanguageList = [], p = props()) {
  const models: ModelStore = createFakeModelStore();
  await models.setLanguages(list);
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ models }}>
        <LanguagesStep {...p} />
      </ServicesProvider>
    </ToastProvider>,
  );
  return { models, p };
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
  it('draws the heading and the list, and nothing about models', async () => {
    await showStep([{ code: 'en', on: true }], props('again'));
    expect(screen.getByText('Which languages do you speak in recordings?')).toBeOnTheScreen();
    expect(screen.getByTestId('step-languages')).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add a language' })).toBeOnTheScreen();
    expect(screen.queryByText('Download now')).toBeNull();
  });

  it('FirstRunStartsWithThePhoneLanguageOn: a Thai phone', async () => {
    phoneLocale('th-TH');
    const { models } = await showStep();
    await waitFor(() => expect(models.languages()).toEqual([{ code: 'th', on: true }]));
    expect(screen.getByText('On at the start · used when unsure')).toBeOnTheScreen();
  });

  it('SkipLeavesAnEmptyListForAThaiPhone', async () => {
    phoneLocale('th-TH');
    const { models, p } = await showStep();
    await waitFor(() => expect(models.languages()).toHaveLength(1));
    await fireEvent.press(screen.getByText('Skip'));
    expect(models.languages()).toEqual([]);
    expect(p.skip).toHaveBeenCalled();
  });

  it('SkipRestoresTheListAsItWasWhenTheStepOpened', async () => {
    const opened: LanguageList = [{ code: 'fr', on: true }];
    const { models } = await showStep(opened, props('again'));
    await fireEvent.press(screen.getByRole('switch', { name: 'French' }));
    await fireEvent.press(screen.getByText('Skip'));
    expect(models.languages()).toEqual(opened);
  });

  it('NextKeepsTheList', async () => {
    phoneLocale('th-TH');
    const { models, p } = await showStep();
    await waitFor(() => expect(models.languages()).toHaveLength(1));
    await fireEvent.press(screen.getByText('Next'));
    expect(models.languages()).toEqual([{ code: 'th', on: true }]);
    expect(p.next).toHaveBeenCalled();
  });

  it('ExistingListIsNotChangedWhenTheStepOpens', async () => {
    phoneLocale('th-TH');
    const existing: LanguageList = [{ code: 'en', on: false }];
    const { models } = await showStep(existing);
    expect(models.languages()).toBe(existing);
  });

  it('AgainModeNeverAddsThePhoneLanguage', async () => {
    phoneLocale('th-TH');
    const { models } = await showStep([], props('again'));
    expect(models.languages()).toEqual([]);
  });

  it('a phone language the table lacks leaves the list empty', async () => {
    phoneLocale('xx-XX');
    const { models } = await showStep();
    expect(models.languages()).toEqual([]);
  });
});
