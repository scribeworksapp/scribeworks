import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { createFakeSetupStore } from '../../core/setup/fakeSetupStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { WelcomeStep } from './WelcomeStep';

const session = createFakeSessionStore({
  serverUrl: 'https://scribe.example.com',
  secret: 'swd_x',
  deviceId: 'd1',
  me: {
    signedIn: true,
    name: 'Priya Shah',
    email: 'priya@example.com',
    photoUrl: null,
    state: 'approved',
    isAdmin: false,
  },
});

async function renderStep() {
  const setup = createFakeSetupStore({ seen: false, steps: {} });
  const next = jest.fn();
  const close = jest.fn();
  await render(
    <ServicesProvider overrides={{ setup, session }}>
      <WelcomeStep
        mode="first"
        progress={{ index: 0, count: 5 }}
        next={next}
        skip={jest.fn()}
        close={close}
      />
    </ServicesProvider>,
  );
  return { setup, next, close };
}

describe('WelcomeStep', () => {
  it('WelcomeGreetsByFirstNameWithTheServerHost', async () => {
    await renderStep();
    expect(await screen.findByText('Welcome, Priya')).toBeTruthy();
    expect(screen.getByText('scribe.example.com')).toBeTruthy();
    expect(screen.getByText('1 of 5')).toBeTruthy();
    for (const line of ['Languages', 'Permissions', 'Upload and privacy', 'A test recording']) {
      expect(screen.getByText(line)).toBeTruthy();
    }
  });

  it('NotNowStopsAtWelcome', async () => {
    const { setup, close, next } = await renderStep();
    await fireEvent.press(await screen.findByText('Not now'));
    await waitFor(() => expect(close).toHaveBeenCalledTimes(1));
    expect(setup.get().stoppedAt).toBe('welcome');
    expect(next).not.toHaveBeenCalled();
  });

  it('SetUpMovesOn', async () => {
    const { setup, next, close } = await renderStep();
    await fireEvent.press(await screen.findByText('Set up'));
    expect(next).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
    expect(setup.get().stoppedAt).toBeNull();
  });
});
