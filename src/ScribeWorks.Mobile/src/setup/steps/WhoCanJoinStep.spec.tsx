import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeAdminSetupApi } from '../../core/admin/fakeAdminSetupApi';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { WhoCanJoinStep } from './WhoCanJoinStep';
import { wizardTestIds } from '../WizardFrame';

async function renderStep(props: Partial<React.ComponentProps<typeof WhoCanJoinStep>> = {}) {
  const adminSetup = createFakeAdminSetupApi({
    signUp: { mode: 'approval', allowedDomains: [], modeLocked: false, domainsLocked: false },
  });
  const session = createFakeSessionStore({
    serverUrl: 'https://scribe.example.com',
    secret: 'swd_x',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: 'Priya Shah',
      email: 'priya@acme.example',
      photoUrl: null,
      state: 'approved',
      isAdmin: true,
    },
  });
  const handlers = { next: jest.fn(), skip: jest.fn(), close: jest.fn() };
  await render(
    <ToastProvider>
      <ServicesProvider overrides={withSessionAuth(session, { adminSetup })}>
        <WhoCanJoinStep mode="first" progress={{ index: 5, count: 7 }} {...handlers} {...props} />
      </ServicesProvider>
    </ToastProvider>,
  );
  return { adminSetup, ...handlers };
}

const saves = (a: Awaited<ReturnType<typeof renderStep>>['adminSetup']) =>
  a.calls.filter((c) => c.method === 'setSignUp').map((c) => c.args[0]);

describe('WhoCanJoinStep', () => {
  it('names the server and draws the section', async () => {
    await renderStep();
    expect(screen.getByText('Who can join scribe.example.com?')).toBeOnTheScreen();
    expect(screen.getByText('YOUR SERVER · ADMINS')).toBeOnTheScreen();
    expect(await screen.findByText('People you approve')).toBeOnTheScreen();
    expect(
      screen.getByText('New people show up under People in the web app, where you approve them.'),
    ).toBeOnTheScreen();
  });

  it('Next saves the added domain and moves on', async () => {
    const { adminSetup, next } = await renderStep();
    await fireEvent.press(await screen.findByText('Add acme.example'));
    await fireEvent.press(screen.getByTestId(wizardTestIds.primary));
    await waitFor(() => expect(next).toHaveBeenCalledTimes(1));
    expect(saves(adminSetup)).toEqual([{ mode: 'approval', allowedDomains: ['acme.example'] }]);
  });

  it('SkipDoesntSaveTheSuggestion', async () => {
    const { adminSetup, skip, next } = await renderStep();
    await fireEvent.press(await screen.findByText('Add acme.example'));
    await fireEvent.press(screen.getByTestId(wizardTestIds.secondary));
    expect(skip).toHaveBeenCalledTimes(1);
    expect(next).not.toHaveBeenCalled();
    expect(saves(adminSetup)).toEqual([]);
  });

  it('a repeat run saves at once and Next only moves on', async () => {
    const { adminSetup, next } = await renderStep({ mode: 'again' });
    await fireEvent.press(await screen.findByText('Only people you invite'));
    await waitFor(() => expect(saves(adminSetup)).toHaveLength(1));
    expect(screen.queryByText('Add acme.example')).toBeNull();
    await fireEvent.press(screen.getByTestId(wizardTestIds.primary));
    expect(next).toHaveBeenCalledTimes(1);
    expect(saves(adminSetup)).toHaveLength(1);
  });
});
