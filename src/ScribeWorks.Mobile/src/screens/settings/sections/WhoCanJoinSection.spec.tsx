import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { createFakeAdminSetupApi } from '../../../core/admin/fakeAdminSetupApi';
import type { AdminSetupView, SignUpSettings } from '../../../core/admin/AdminSetupApi';
import { createFakeSessionStore } from '../../../core/session/fakeSessionStore';
import { ServicesProvider } from '../../../services/ServicesProvider';
import type { StepContext } from '../../../settings/types';
import { ToastProvider } from '../../../theme';
import { withSessionAuth } from '../../../testing/withSessionAuth';
import { section, WhoCanJoinSection } from './WhoCanJoinSection';

const signUp: SignUpSettings = {
  mode: 'approval',
  allowedDomains: ['example.com'],
  modeLocked: false,
  domainsLocked: false,
};
const view = (reason: AdminSetupView['whoCanJoin']['reason'] = null): AdminSetupView => ({
  aiProvider: { show: true, reason: null, providerName: null },
  whoCanJoin: { show: reason !== 'not_google', reason },
});

function setup(
  options: {
    isAdmin?: boolean;
    signUp?: SignUpSettings;
    setup?: AdminSetupView;
    email?: string;
  } = {},
) {
  const adminSetup = createFakeAdminSetupApi({
    setup: options.setup ?? view(),
    signUp: options.signUp ?? signUp,
  });
  const session = createFakeSessionStore({
    serverUrl: 'https://scribe.example.com',
    secret: 'swd_x',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: 'Priya Shah',
      email: options.email ?? 'priya@acme.example',
      photoUrl: null,
      state: 'approved',
      isAdmin: options.isAdmin ?? true,
    },
  });
  const wrap = (child: React.ReactNode) => (
    <ToastProvider>
      <ServicesProvider overrides={withSessionAuth(session, { adminSetup })}>
        {child}
      </ServicesProvider>
    </ToastProvider>
  );
  return { adminSetup, wrap };
}

const setCalls = (a: ReturnType<typeof setup>['adminSetup']) =>
  a.calls.filter((c) => c.method === 'setSignUp').map((c) => c.args[0]);

describe('WhoCanJoinSection', () => {
  it('MembersDontSeeWhoCanJoin', async () => {
    const { wrap, adminSetup } = setup({ isAdmin: false });
    const hook = await renderHook(() => section.useVisible?.(), {
      wrapper: ({ children }) => wrap(children),
    });
    expect(hook.result.current).toBe(false);
    expect(adminSetup.calls).toEqual([]);
  });

  it('shows to an admin when the server signs in with Google', async () => {
    const { wrap } = setup();
    const hook = await renderHook(() => section.useVisible?.(), {
      wrapper: ({ children }) => wrap(children),
    });
    await waitFor(() => expect(hook.result.current).toBe(true));
  });

  it('ProxySignInHidesWhoCanJoin', async () => {
    const { wrap, adminSetup } = setup({ setup: view('not_google') });
    const hook = await renderHook(() => section.useVisible?.(), {
      wrapper: ({ children }) => wrap(children),
    });
    await waitFor(() => expect(adminSetup.calls.map((c) => c.method)).toEqual(['setup']));
    expect(hook.result.current).toBe(false);
  });

  it('PickingInviteOnlySaves', async () => {
    const { wrap, adminSetup } = setup();
    await render(wrap(<WhoCanJoinSection />));
    await fireEvent.press(await screen.findByText('Only people you invite'));
    await waitFor(() =>
      expect(setCalls(adminSetup)).toEqual([
        { mode: 'invite_only', allowedDomains: ['example.com'] },
      ]),
    );
  });

  it('AddingADomainSaves', async () => {
    const { wrap, adminSetup } = setup();
    await render(wrap(<WhoCanJoinSection />));
    await fireEvent.press(await screen.findByText('Add a domain'));
    await fireEvent.changeText(screen.getByLabelText('Domain'), 'acme.example');
    await fireEvent.press(screen.getByText('Add'));
    await waitFor(() =>
      expect(setCalls(adminSetup)).toEqual([
        { mode: 'approval', allowedDomains: ['example.com', 'acme.example'] },
      ]),
    );
    expect(await screen.findByText('acme.example')).toBeOnTheScreen();
  });

  it('RemovingADomainSaves', async () => {
    const { wrap, adminSetup } = setup();
    await render(wrap(<WhoCanJoinSection />));
    await fireEvent.press(await screen.findByLabelText('Remove example.com'));
    await waitFor(() =>
      expect(setCalls(adminSetup)).toEqual([{ mode: 'approval', allowedDomains: [] }]),
    );
    await waitFor(() => expect(screen.queryByText('example.com')).toBeNull());
  });

  it('AnInvalidDomainIsRefusedUnderTheField', async () => {
    const { wrap, adminSetup } = setup();
    adminSetup.failWith('setSignUp', 'invalid_domain');
    await render(wrap(<WhoCanJoinSection />));
    await fireEvent.press(await screen.findByText('Add a domain'));
    await fireEvent.changeText(screen.getByLabelText('Domain'), 'acme.example');
    await fireEvent.press(screen.getByText('Add'));
    expect(
      await screen.findByText('That is not a domain. Use a name like example.com.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('acme.example')).toBeNull();
  });

  it('FailedSaveRollsBackWithAToast', async () => {
    const { wrap, adminSetup } = setup();
    adminSetup.failWith('setSignUp', { status: 500 } as never);
    await render(wrap(<WhoCanJoinSection />));
    await fireEvent.press(await screen.findByText('Only people you invite'));
    expect(await screen.findByText("Couldn't save that. Try again.")).toBeOnTheScreen();
    expect(
      screen.getByTestId('radio-approval-on', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(
      screen.getByTestId('radio-invite_only-off', { includeHiddenElements: true }),
    ).toBeOnTheScreen();
    expect(setCalls(adminSetup)).toHaveLength(1);
  });

  it('LockedPartIsGreyed', async () => {
    const { wrap, adminSetup } = setup({
      signUp: { ...signUp, modeLocked: true, domainsLocked: true },
    });
    await render(wrap(<WhoCanJoinSection />));
    await screen.findByText('People you approve');
    expect(screen.getAllByText("Set by the server's environment")).toHaveLength(2);
    expect(screen.queryByText('Add a domain')).toBeNull();
    expect(screen.queryByLabelText('Remove example.com')).toBeNull();
    await fireEvent.press(screen.getByText('Only people you invite'));
    expect(setCalls(adminSetup)).toEqual([]);
  });

  describe('in the first-run step', () => {
    const first = (): StepContext => ({ mode: 'first', next: jest.fn(), setPrimary: jest.fn() });
    const empty = { ...signUp, allowedDomains: [] };

    it('FirstRunSuggestsTheAdminsDomain', async () => {
      const { wrap, adminSetup } = setup({ signUp: empty });
      const step = first();
      await render(wrap(<WhoCanJoinSection step={step} />));
      expect(await screen.findByText('Add acme.example')).toBeOnTheScreen();
      expect(screen.getByText('From your own address')).toBeOnTheScreen();
      await fireEvent.press(screen.getByText('Add acme.example'));
      expect(setCalls(adminSetup)).toEqual([]);

      const primary = (step.setPrimary as jest.Mock).mock.calls.at(-1)[0];
      expect(primary.label).toBe('Next');
      await act(async () => primary.onPress());
      expect(setCalls(adminSetup)).toEqual([
        { mode: 'approval', allowedDomains: ['acme.example'] },
      ]);
      expect(step.next).toHaveBeenCalledTimes(1);
    });

    it('APublicEmailDomainIsNeverSuggested', async () => {
      const { wrap } = setup({ signUp: empty, email: 'priya@gmail.com' });
      await render(wrap(<WhoCanJoinSection step={first()} />));
      expect(await screen.findByText('Add a domain')).toBeOnTheScreen();
      expect(screen.queryByText('Add gmail.com')).toBeNull();
      expect(screen.queryByText('From your own address')).toBeNull();
    });

    it('NextWithoutTappingDoesntSaveTheSuggestion', async () => {
      const { wrap, adminSetup } = setup({ signUp: empty });
      const step = first();
      await render(wrap(<WhoCanJoinSection step={step} />));
      await screen.findByText('Add acme.example');
      const primary = (step.setPrimary as jest.Mock).mock.calls.at(-1)[0];
      await act(async () => primary.onPress());
      expect(setCalls(adminSetup)).toEqual([{ mode: 'approval', allowedDomains: [] }]);
      expect(step.next).toHaveBeenCalledTimes(1);
    });

    it('a failed Next stays on the step with a toast', async () => {
      const { wrap, adminSetup } = setup({ signUp: empty });
      adminSetup.failWith('setSignUp', 'locked_by_environment');
      const step = first();
      await render(wrap(<WhoCanJoinSection step={step} />));
      await screen.findByText('Add acme.example');
      const primary = (step.setPrimary as jest.Mock).mock.calls.at(-1)[0];
      await act(async () => primary.onPress());
      expect(await screen.findByText("Couldn't save that. Try again.")).toBeOnTheScreen();
      expect(step.next).not.toHaveBeenCalled();
    });

    it('takes the button once, however often the step context changes', async () => {
      const { wrap } = setup({ signUp: empty });
      const setPrimary = jest.fn();
      const ui = (s: StepContext) => wrap(<WhoCanJoinSection step={s} />);
      const view = await render(ui({ mode: 'first', next: jest.fn(), setPrimary }));
      await screen.findByText('Add acme.example');
      const calls = setPrimary.mock.calls.length;
      await view.rerender(ui({ mode: 'first', next: jest.fn(), setPrimary: (p) => setPrimary(p) }));
      await view.rerender(ui({ mode: 'first', next: jest.fn(), setPrimary: (p) => setPrimary(p) }));
      expect(setPrimary.mock.calls.length).toBe(calls);
    });
  });
});
