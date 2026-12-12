import { act, fireEvent, render, screen } from '@testing-library/react-native';
import type { LanguageList } from '../../../core/languages/list';
import { createFakeModelStore } from '../../../core/transcribe/fakeTranscribe';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { ToastProvider } from '../../../theme';
import type { StepContext } from '../../../settings/types';
import { LanguagesSection } from './LanguagesSection';

async function renderSection(list: LanguageList = [], step?: StepContext) {
  const models = createFakeModelStore();
  await models.setLanguages(list);
  const setLanguages = jest.spyOn(models, 'setLanguages');
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ models }}>
        <LanguagesSection step={step} />
      </ServicesProvider>
    </ToastProvider>,
  );
  return { models, setLanguages };
}

const action = (label: string, actionName: string) =>
  fireEvent(screen.getByLabelText(new RegExp(`^${label},`)), 'accessibilityAction', {
    nativeEvent: { actionName },
  });

const englishThai: LanguageList = [
  { code: 'en', on: true },
  { code: 'th', on: true },
];

describe('LanguagesSection', () => {
  it('ShowsTheDefaultAndTheStartState: the first one on is used when unsure', async () => {
    await renderSection([
      { code: 'en', on: true },
      { code: 'de', on: true },
      { code: 'th', on: false },
    ]);
    expect(screen.getByText('On at the start · used when unsure')).toBeOnTheScreen();
    expect(screen.getByText('On at the start')).toBeOnTheScreen();
    expect(screen.getByText('Off at the start')).toBeOnTheScreen();
    // M5 and M7 show no line under the list in Settings.
    expect(screen.queryByText(/The first one is your default/)).toBeNull();
  });

  it('explains the order in the wizard step (M1)', async () => {
    await renderSection(englishThai, { mode: 'first', next: jest.fn(), setPrimary: jest.fn() });
    expect(screen.getByText(/The first one is your default/)).toBeOnTheScreen();
  });

  it('keeps the default language normal when the model does not know it (M7)', async () => {
    const { models } = await renderSection(englishThai);
    await act(async () => {
      await models.select('gigaspeech2-thai');
    });
    expect(screen.getByText('On at the start · used when unsure')).toBeOnTheScreen();
    expect(screen.queryByText("GigaSpeech 2 Thai doesn't know English")).toBeNull();
    expect(screen.queryByText('Your list is kept for the other models.')).toBeNull();
  });

  it('AddsJapaneseFromTheSearch: last and off, and the sheet closes', async () => {
    const { models } = await renderSection(englishThai);
    await fireEvent.press(screen.getByRole('button', { name: 'Add a language' }));
    await fireEvent.changeText(screen.getByLabelText('Search languages'), '日本');
    expect(screen.queryByRole('button', { name: 'French' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Japanese' }));
    expect(models.languages()).toEqual([...englishThai, { code: 'ja', on: false }]);
    expect(screen.queryByLabelText('Search languages')).toBeNull();
  });

  it('ListsLanguagesByNameAndGreysTheAddedOnes', async () => {
    await renderSection(englishThai);
    await fireEvent.press(screen.getByRole('button', { name: 'Add a language' }));
    const names = screen
      .getAllByRole('button')
      .map((b) => b.props.accessibilityLabel as string)
      .filter((l) => ['Bulgarian', 'English', 'Thai', 'Vietnamese'].includes(l));
    expect(names).toEqual(['Bulgarian', 'English', 'Thai', 'Vietnamese']);
    expect(screen.getAllByText('Added')).toHaveLength(2);
    expect(screen.getByRole('button', { name: 'English' })).toBeDisabled();
  });

  it('TurningOffTheFirstMovesTheDefaultToTheNext', async () => {
    await renderSection(englishThai);
    await fireEvent.press(screen.getByRole('switch', { name: 'English' }));
    expect(await screen.findByText('Off at the start')).toBeOnTheScreen();
    expect(screen.getByText('On at the start · used when unsure')).toBeOnTheScreen();
    expect(screen.getByLabelText('Thai, On at the start · used when unsure')).toBeOnTheScreen();
  });

  it('MoveUpSavesTheNewOrderOnce', async () => {
    const { models, setLanguages } = await renderSection(englishThai);
    await act(async () => action('Thai', 'moveUp'));
    expect(setLanguages).toHaveBeenCalledTimes(1);
    expect(models.languages().map((l) => l.code)).toEqual(['th', 'en']);
    expect(screen.getByLabelText('Thai, On at the start · used when unsure')).toBeOnTheScreen();
  });

  it('MoveDownIsOnlyOfferedBelowTheLast', async () => {
    const { models } = await renderSection(englishThai);
    await act(async () => action('English', 'moveDown'));
    expect(models.languages().map((l) => l.code)).toEqual(['th', 'en']);
    const row = screen.getByLabelText(/^English,/);
    expect(row.props.accessibilityActions.map((a: { name: string }) => a.name)).toEqual([
      'moveUp',
      'remove',
    ]);
  });

  it('RemovingTheLastOneShowsTheEmptyState', async () => {
    const { models } = await renderSection([{ code: 'en', on: true }]);
    await act(async () => action('English', 'remove'));
    expect(models.languages()).toEqual([]);
    expect(screen.getByText('No languages yet')).toBeOnTheScreen();
    expect(
      screen.getByText(/Whisper works out the language of each phrase by itself/),
    ).toBeOnTheScreen();
    expect(screen.getByRole('button', { name: 'Add a language' })).toBeOnTheScreen();
  });

  it('RemoveButtonRemovesTheRow', async () => {
    const { models } = await renderSection(englishThai);
    // A closed row hides its Remove button from a screen reader; the Remove action covers it.
    expect(screen.queryByRole('button', { name: 'Remove Thai' })).toBeNull();
    await fireEvent.press(screen.getByRole('button', { name: 'Remove Thai', hidden: true }));
    expect(models.languages()).toEqual([{ code: 'en', on: true }]);
  });

  it('HidesTheRemoveButtonFromAccessibilityWhileTheRowIsClosed, and the action still removes', async () => {
    const { models } = await renderSection(englishThai);
    expect(screen.queryAllByRole('button', { name: /^Remove / })).toHaveLength(0);
    await act(async () => action('Thai', 'remove'));
    expect(models.languages()).toEqual([{ code: 'en', on: true }]);
  });

  it('GreyedRowKeepsItsSwitch: a language the model does not know', async () => {
    const { models } = await renderSection(englishThai);
    await act(async () => {
      await models.select('parakeet-tdt-0.6b-int8');
    });
    expect(screen.getByText("Parakeet doesn't know Thai")).toBeOnTheScreen();
    expect(screen.getByText('Your list is kept for the other models.')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('switch', { name: 'Thai' }));
    expect(models.languages()).toEqual([
      { code: 'en', on: true },
      { code: 'th', on: false },
    ]);
  });

  it('AddingThaiNeverChangesTheSelectedModel', async () => {
    const { models } = await renderSection([{ code: 'en', on: true }]);
    const before = models.selectedId();
    await fireEvent.press(screen.getByRole('button', { name: 'Add a language' }));
    await fireEvent.press(screen.getByRole('button', { name: 'Thai' }));
    expect(models.selectedId()).toBe(before);
  });
});
