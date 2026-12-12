import { fireEvent, render, screen } from '@testing-library/react-native';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { SettingsSearchResults } from './SettingsSearchResults';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  useIsFocused: () => true,
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('react').useEffect(effect, [effect]),
}));

async function search(query: string) {
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{}}>
        <SettingsSearchResults query={query} />
      </ServicesProvider>
    </ToastProvider>,
  );
}

describe('SettingsSearchResults', () => {
  beforeEach(() => {
    mockPush.mockClear();
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response(null, { status: 404 }));
  });
  afterEach(() => jest.restoreAllMocks());

  it('SearchShowsTheCountAndEachMatchWithItsPath', async () => {
    await search('charging');

    expect(screen.getByText(/^\d+ settings?$/)).toBeOnTheScreen();
    const result = screen.getByTestId('search-result-when-it-runs.only-charging');
    expect(result).toHaveTextContent(/Only while charging.*Processing & upload › When it runs/);
  });

  it('MatchedLettersAreHighlighted', async () => {
    await search('speaker');

    expect(screen.queryAllByTestId('highlight').length).toBeGreaterThan(0);
  });

  it('ASwitchInTheResultsChangesTheSetting', async () => {
    await search('only while charging');

    const toggle = screen.getByLabelText('Only while charging');
    expect(toggle.props.accessibilityState?.checked).toBe(false);
    await fireEvent.press(toggle);
    expect(screen.getByLabelText('Only while charging').props.accessibilityState?.checked).toBe(
      true,
    );
  });

  it('ANavRowOpensItsGroupAtTheRow', async () => {
    await search('when to transcribe');

    await fireEvent.press(screen.getByTestId('search-result-when-it-runs.when'));

    expect(mockPush).toHaveBeenCalledWith('/settings/processing?row=when-it-runs.when');
  });

  it('NoMatchSaysNothingCalledThatAndShowsTheGroups', async () => {
    await search('zzzqqq');

    expect(screen.getByText('Nothing called that')).toBeOnTheScreen();
    expect(screen.getByTestId('settings-group-list')).toBeOnTheScreen();
  });

  it('HiddenSectionsAreNotFound', async () => {
    await search('People you approve');

    expect(screen.queryByTestId('search-result-who-can-join.approve')).toBeNull();
    expect(screen.getByText('Nothing called that')).toBeOnTheScreen();
  });
});
