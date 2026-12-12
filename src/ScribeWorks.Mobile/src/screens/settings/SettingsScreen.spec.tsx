import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { settingsGroups } from '../../settings/registry';
import { ToastProvider } from '../../theme';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { SettingsScreen } from './SettingsScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: mockPush, back: jest.fn() }),
  useIsFocused: () => true,
  useFocusEffect: (effect: () => void | (() => void)) =>
    jest.requireActual('react').useEffect(effect, [effect]),
}));
jest.mock('./SettingsSearchResults', () => ({
  SettingsSearchResults: ({ query }: { query: string }) => {
    const { Text: Label } = jest.requireActual('react-native');
    return <Label testID="search-results">{`results for ${query}`}</Label>;
  },
}));

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example/app',
  secret: 'swd_x',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'Sam Rivera',
    email: 'sam@example.com',
    photoUrl: null,
    state: 'approved',
    isAdmin: false,
  },
});

async function open() {
  await render(
    <ToastProvider>
      <ServicesProvider overrides={withSessionAuth(session, {})}>
        <SettingsScreen />
      </ServicesProvider>
    </ToastProvider>,
  );
}

describe('SettingsScreen', () => {
  beforeEach(() => mockPush.mockClear());

  it('SettingsListOpensEachGroup', async () => {
    await open();

    const groups = settingsGroups.filter((g) => g.id !== 'account');
    for (const group of groups) {
      await fireEvent.press(screen.getByTestId(`settings-group-${group.id}`));
      expect(mockPush).toHaveBeenLastCalledWith(`/settings/${group.id}`);
    }
    expect(mockPush).toHaveBeenCalledTimes(7);
  });

  it('opens the account group from the account card', async () => {
    await open();

    expect(screen.getByText('Sam Rivera')).toBeOnTheScreen();
    expect(screen.getByText('scribe.example · Member')).toBeOnTheScreen();
    await fireEvent.press(screen.getByTestId('settings-account-card'));
    expect(mockPush).toHaveBeenLastCalledWith('/settings/account');
  });

  it('TypingInSearchHidesTheCardAndGroups', async () => {
    await open();
    expect(screen.getByTestId('settings-group-list')).toBeOnTheScreen();
    expect(screen.getByTestId('settings-account-card')).toBeOnTheScreen();
    expect(screen.queryByTestId('search-results')).toBeNull();

    await fireEvent.changeText(screen.getByLabelText('Search settings'), 'upload');

    expect(screen.getByTestId('search-results')).toHaveTextContent('results for upload');
    expect(screen.queryByTestId('settings-group-list')).toBeNull();
    expect(screen.queryByTestId('settings-account-card')).toBeNull();
  });

  it('ClearingSearchBringsThemBack', async () => {
    await open();
    await fireEvent.changeText(screen.getByTestId('settings-search'), 'upload');
    expect(screen.queryByTestId('settings-group-list')).toBeNull();

    await fireEvent.changeText(screen.getByTestId('settings-search'), '   ');

    expect(screen.getByTestId('settings-group-list')).toBeOnTheScreen();
    expect(screen.getByTestId('settings-account-card')).toBeOnTheScreen();
    expect(screen.queryByTestId('search-results')).toBeNull();
  });

  it('TheClearButtonEmptiesTheSearch', async () => {
    await open();
    expect(screen.queryByLabelText('Clear search')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('settings-search'), 'upload');

    await fireEvent.press(screen.getByLabelText('Clear search'));

    expect(screen.getByTestId('settings-search').props.value).toBe('');
    expect(screen.getByTestId('settings-group-list')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Clear search')).toBeNull();
  });

  it('draws the Settings heading and the screen id', async () => {
    await open();

    expect(screen.getByTestId('screen-p6-settings')).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Settings' })).toBeOnTheScreen();
  });
});
