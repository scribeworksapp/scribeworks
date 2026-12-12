import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { AccountCard } from './AccountCard';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));

function show(me: Partial<{ state: string; isAdmin: boolean }> = {}) {
  const session = createFakeSessionStore({
    serverUrl: 'https://scribe.example.com/',
    secret: 'swd_x',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: 'Priya Shah',
      email: 'priya@example.com',
      photoUrl: null,
      state: 'approved',
      isAdmin: false,
      ...me,
    },
  } as never);
  return render(
    <ServicesProvider overrides={{ session }}>
      <AccountCard />
    </ServicesProvider>,
  );
}

describe('account card', () => {
  beforeEach(() => mockPush.mockClear());

  it('AccountCardShowsNameServerAndRole', async () => {
    await show();
    expect(screen.getByText('Priya Shah')).toBeOnTheScreen();
    expect(screen.getByText('PS')).toBeOnTheScreen();
    expect(screen.getByText('scribe.example.com · Member')).toBeOnTheScreen();
  });

  it('AccountCardShowsAdmin', async () => {
    await show({ isAdmin: true });
    expect(screen.getByText('scribe.example.com · Admin')).toBeOnTheScreen();
  });

  it('AccountCardOpensAccountGroup', async () => {
    await show();
    await fireEvent.press(screen.getByTestId('settings-account-card'));
    expect(mockPush).toHaveBeenCalledWith('/settings/account');
  });

  it('PendingPersonSeesWaitingForApproval', async () => {
    await show({ state: 'pending' });
    expect(screen.getByText('scribe.example.com · Waiting for approval')).toBeOnTheScreen();
    expect(screen.queryByText(/Member/)).toBeNull();
  });
});
