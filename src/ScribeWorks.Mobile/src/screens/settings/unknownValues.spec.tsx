import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import { createFakeAdminSetupApi } from '../../core/admin/fakeAdminSetupApi';
import type { AdminSetupView, SignUpSettings } from '../../core/admin/AdminSetupApi';
import { createFakeAiApi } from '../../core/ai/fakeAiApi';
import { createFakeSessionStore } from '../../core/session/fakeSessionStore';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { createFakeVocabularyStore } from '../../core/vocabulary/fakeVocabularyStore';
import type { StoredVocabulary } from '../../core/vocabulary/types';
import { ServicesProvider } from '../../services/ServicesProvider';
import type { StepContext } from '../../settings/types';
import { withSessionAuth } from '../../testing/withSessionAuth';
import { ToastProvider } from '../../theme';
import { golden } from '../../upload/goldenShape';
import { AccountCard } from './AccountCard';
import { AiServerSection } from './sections/AiServerSection';
import { AccountSection, accountTestIds } from './sections/AccountSection';
import { section, WhoCanJoinSection } from './sections/WhoCanJoinSection';
import { VocabularyScreen } from './VocabularyScreen';

jest.mock('expo-router', () => {
  const { View } = jest.requireActual<typeof import('react-native')>('react-native');
  return {
    useRouter: () => ({ push: jest.fn() }),
    Stack: {
      Screen: ({ options }: { options?: { headerRight?: () => React.ReactNode } }) => (
        <View>{options?.headerRight?.()}</View>
      ),
    },
  };
});

afterEach(() => jest.restoreAllMocks());

function sessionWith(me: object) {
  return createFakeSessionStore({
    serverUrl: 'https://scribe.example',
    secret: 'swd_x',
    deviceId: 'd1',
    me: {
      signedIn: true,
      name: 'Sam',
      email: 'sam@acme.example',
      photoUrl: null,
      state: 'approved',
      isAdmin: false,
      ...me,
    },
  } as never);
}

describe('a value the app has never seen', () => {
  it('an unknown AI location has no pill', async () => {
    const ai = createFakeAiApi();
    const settings = await ai.getAiSettings();
    ai.getAiSettings = async () => ({
      ...settings,
      tasks: settings.tasks.map((task) => ({ ...task, where: 'unknown' as const })),
    });
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ ai }}>
          <AiServerSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(await screen.findByText('Summary')).toBeOnTheScreen();
    expect(screen.queryByText('Cloud')).toBeNull();
    expect(screen.queryByText('Local')).toBeNull();
  });

  it('an unknown account state has no role', async () => {
    const session = sessionWith({ state: 'unknown', isAdmin: true });
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 404 }));
    await render(
      <ServicesProvider overrides={withSessionAuth(session, {})}>
        <AccountSection />
        <AccountCard />
      </ServicesProvider>,
    );
    expect(screen.queryByTestId(accountTestIds.role)).toBeNull();
    expect(screen.queryByText('Admin')).toBeNull();
    expect(screen.queryByText('Member')).toBeNull();
    expect(screen.queryByText('Connected')).toBeNull();
    expect(screen.getAllByText('scribe.example')).toHaveLength(2);
  });

  it('a rejected account has no role', async () => {
    const session = sessionWith({ state: 'rejected', isAdmin: true });
    jest.spyOn(globalThis, 'fetch').mockResolvedValue(new Response('{}', { status: 404 }));
    await render(
      <ServicesProvider overrides={withSessionAuth(session, {})}>
        <AccountSection />
        <AccountCard />
      </ServicesProvider>,
    );
    expect(screen.queryByTestId(accountTestIds.role)).toBeNull();
    expect(screen.queryByText('Admin')).toBeNull();
    expect(screen.queryByText('Member')).toBeNull();
    expect(screen.queryByText('Connected')).toBeNull();
    expect(screen.getAllByText('scribe.example')).toHaveLength(2);
  });

  it('an unknown sign-in mode says signed in without saying how', async () => {
    const session = sessionWith({});
    const fetchSpy = jest
      .spyOn(globalThis, 'fetch')
      .mockResolvedValue(
        new Response(
          JSON.stringify({ ...(golden('identity/auth-options.json') as object), mode: 'passkey' }),
        ),
      );
    await render(
      <ServicesProvider overrides={withSessionAuth(session, {})}>
        <AccountSection />
      </ServicesProvider>,
    );
    // The line reads "Signed in" only once the options reply is applied; before it the card shows the name and email.
    expect(await screen.findByText('Signed in')).toBeOnTheScreen();
    expect(fetchSpy.mock.calls.some(([url]) => String(url).includes('/auth/options'))).toBe(true);
    expect(screen.queryByText(/with Google/)).toBeNull();
    expect(screen.queryByText('Sam · sam@acme.example')).toBeNull();
  });

  describe('who can join', () => {
    const known: SignUpSettings = {
      mode: 'approval',
      allowedDomains: ['example.com'],
      modeLocked: false,
      domainsLocked: false,
    };
    const unknownMode: SignUpSettings = { ...known, mode: 'unknown' };
    const setupView = (reason: AdminSetupView['whoCanJoin']['reason'], show: boolean) =>
      ({
        aiProvider: { show: true, reason: null, providerName: null },
        whoCanJoin: { show, reason },
      }) as AdminSetupView;

    function arrange(signUp: SignUpSettings, setup = setupView(null, true)) {
      const adminSetup = createFakeAdminSetupApi({ setup, signUp });
      const wrap = (child: React.ReactNode) => (
        <ToastProvider>
          <ServicesProvider
            overrides={withSessionAuth(sessionWith({ isAdmin: true }), { adminSetup })}
          >
            {child}
          </ServicesProvider>
        </ToastProvider>
      );
      return { adminSetup, wrap };
    }
    const saves = (a: ReturnType<typeof arrange>['adminSetup']) =>
      a.calls.filter((c) => c.method === 'setSignUp');

    it('an unknown admin step reason follows the servers show', async () => {
      for (const show of [true, false]) {
        const { wrap } = arrange(known, setupView('unknown', show));
        const hook = await renderHook(() => section.useVisible?.(), {
          wrapper: ({ children }) => wrap(children),
        });
        await waitFor(() => expect(hook.result.current).toBe(show));
      }
    });

    it('an unknown who-can-join mode ticks nothing', async () => {
      const { wrap } = arrange(unknownMode);
      await render(wrap(<WhoCanJoinSection />));
      await screen.findByText('People you approve');
      const hidden = { includeHiddenElements: true };
      expect(screen.queryByTestId('radio-approval-on', hidden)).toBeNull();
      expect(screen.queryByTestId('radio-invite_only-on', hidden)).toBeNull();
      expect(screen.getByTestId('radio-approval-off', hidden)).toBeOnTheScreen();
      expect(screen.getByTestId('radio-invite_only-off', hidden)).toBeOnTheScreen();
    });

    it('saving who can join requires picking one', async () => {
      const { wrap, adminSetup } = arrange(unknownMode);
      const step: StepContext = { mode: 'first', next: jest.fn(), setPrimary: jest.fn() };
      await render(wrap(<WhoCanJoinSection step={step} />));
      await screen.findByText('People you approve');
      const next = () => (step.setPrimary as jest.Mock).mock.calls.at(-1)[0];
      await act(async () => next().onPress());
      expect(saves(adminSetup)).toEqual([]);
      expect(step.next).not.toHaveBeenCalled();
      expect(await screen.findByText('Pick who can join first.')).toBeOnTheScreen();

      await fireEvent.press(screen.getByText('Only people you invite'));
      await act(async () => next().onPress());
      expect(saves(adminSetup).map((c) => c.args[0])).toEqual([
        { mode: 'invite_only', allowedDomains: ['example.com'] },
      ]);
      expect(step.next).toHaveBeenCalledTimes(1);
    });
    it('adding a domain with an unknown who-can-join mode keeps the sheet and the domain', async () => {
      const { wrap, adminSetup } = arrange(unknownMode);
      await render(wrap(<WhoCanJoinSection />));
      await fireEvent.press(await screen.findByText('Add a domain'));
      await fireEvent.changeText(screen.getByLabelText('Domain'), 'new.example');
      await fireEvent.press(screen.getByLabelText('Add'));
      expect(await screen.findByText('Pick who can join first.')).toBeOnTheScreen();
      expect(saves(adminSetup)).toEqual([]);
      expect(screen.getByLabelText('Domain').props.value).toBe('new.example');
    });
  });

  it('an unknown vocabulary list is listed under all and not editable', async () => {
    const stored: StoredVocabulary = {
      stamp: 's',
      syncedAt: new Date().toISOString(),
      hotwords: [],
      counts: { all: 2, mine: 1, server: 0 },
      rows: [
        {
          id: 't1',
          writeAs: 'kubectl',
          heardAs: [],
          note: null,
          list: 'mine',
          locked: false,
          overridesServer: false,
          appliedLabel: '0',
          isNew: false,
        },
        {
          id: 't2',
          writeAs: 'Halyard',
          heardAs: [],
          note: null,
          list: 'unknown',
          locked: false,
          overridesServer: false,
          appliedLabel: '0',
          isNew: false,
        },
      ],
    };
    await render(
      <ServicesProvider
        overrides={{
          api: createFakeRecordingsApi(),
          vocabularyStore: createFakeVocabularyStore(stored),
          syncVocabulary: jest.fn(async () => undefined),
        }}
      >
        <ToastProvider>
          <VocabularyScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    expect(await screen.findByText('Halyard')).toBeOnTheScreen();
    expect(screen.queryByLabelText('Edit Halyard')).toBeNull();
    expect(screen.getByLabelText('Edit kubectl')).toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText(/^Mine/));
    expect(screen.queryByText('Halyard')).toBeNull();
  });

  it('an unknown vocabulary flag is left out', async () => {
    const stored: StoredVocabulary = {
      stamp: 's',
      syncedAt: new Date().toISOString(),
      hotwords: [],
      counts: { all: 0, mine: 0, server: 0 },
      rows: [],
    };
    const api = createFakeRecordingsApi();
    const addTerm = api.addTerm;
    api.addTerm = async (request) => {
      const result = await addTerm(request);
      return { ...result, term: { ...result.term, flags: ['unknown'] } };
    };
    await render(
      <ServicesProvider
        overrides={{
          api,
          vocabularyStore: createFakeVocabularyStore(stored),
          syncVocabulary: jest.fn(async () => undefined),
        }}
      >
        <ToastProvider>
          <VocabularyScreen />
        </ToastProvider>
      </ServicesProvider>,
    );
    await fireEvent.press(await screen.findByLabelText('Add a word'));
    await fireEvent.changeText(screen.getByLabelText('Write as'), 'Okafor');
    await fireEvent.press(screen.getByText('Save'));
    await waitFor(() => expect(screen.queryByLabelText('Write as')).not.toBeOnTheScreen());
    expect(screen.queryByText(/unknown/i)).toBeNull();
  });
});
