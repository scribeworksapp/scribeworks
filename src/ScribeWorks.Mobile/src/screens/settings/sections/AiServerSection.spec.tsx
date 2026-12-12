import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeAdminSetupApi } from '../../../core/admin/fakeAdminSetupApi';
import { createFakeAiApi } from '../../../core/ai/fakeAiApi';
import { ApiFailure } from '../../../core/upload/RecordingsApi';
import { ToastProvider } from '../../../theme';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { AiServerSection } from './AiServerSection';

// The default reader is a member: the setup form shows only when a test makes the reader an admin.
async function setup(prepare?: (ai: ReturnType<typeof createFakeAiApi>) => void, admin = false) {
  const ai = createFakeAiApi();
  prepare?.(ai);
  const adminSetup = createFakeAdminSetupApi();
  if (admin) adminSetup.view.aiProvider.show = true;
  else adminSetup.failWith('setup', new ApiFailure('offline'));
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ ai, adminSetup }}>
        <AiServerSection />
      </ServicesProvider>
    </ToastProvider>,
  );
  return ai;
}

describe('AI on your server', () => {
  it('AdminWithNoProviderSeesTheSetup', async () => {
    await setup(undefined, true);
    expect(await screen.findByTestId('ai-provider-setup')).toBeOnTheScreen();
    expect(screen.getByText('Check key')).toBeOnTheScreen();
  });

  it('AlreadySetUpInSettingsShowsTheRows', async () => {
    const ai = createFakeAiApi();
    const adminSetup = createFakeAdminSetupApi();
    adminSetup.failWith('quickAiSetup', 'already_set_up');
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ ai, adminSetup }}>
          <AiServerSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    await fireEvent.changeText(await screen.findByLabelText('OpenRouter key'), 'sk-or-v1-x');
    await fireEvent.press(screen.getByText('Check key'));
    await waitFor(() => expect(screen.queryByTestId('ai-provider-setup')).not.toBeOnTheScreen());
    expect(await screen.findByText('Summary')).toBeOnTheScreen();
  });

  it('MemberSeesReadOnlyRows', async () => {
    await setup();
    expect(await screen.findByText('Summary')).toBeOnTheScreen();
    expect(screen.queryByTestId('ai-provider-setup')).not.toBeOnTheScreen();
  });

  it('ShouldShowEachTaskWithWhere', async () => {
    await setup();
    expect(await screen.findByText('Summary')).toBeOnTheScreen();
    expect(screen.getByText('Claude Haiku 5.5 · OpenRouter')).toBeOnTheScreen();
    expect(screen.getByText('Cloud')).toBeOnTheScreen();
    expect(screen.getByText('Clean-up')).toBeOnTheScreen();
    expect(screen.getByText('qwen3:14b · Office GPU')).toBeOnTheScreen();
    expect(screen.getByText('Local')).toBeOnTheScreen();
    expect(
      screen.getByText(/Audio never goes to an LLM\. Change models on the web, in Settings › AI\./),
    ).toBeOnTheScreen();
  });

  it('NotSetUp_ShouldSaySo', async () => {
    await setup((ai) => {
      ai.getAiSettings = async () => ({
        isAdmin: false,
        notSetUp: true,
        notSetUpNote: 'Ask an admin to add a provider.',
        lockedByEnvironment: false,
        privacyNote: 'No task has a model yet, so no transcript text is sent anywhere.',
        denyDataCollection: true,
        denyDataCollectionNote: '',
        providers: [],
        tasks: [],
      });
    });
    expect(await screen.findByText("AI isn't set up on your server")).toBeOnTheScreen();
    expect(screen.queryByText('Cloud')).not.toBeOnTheScreen();
  });

  it('LoadError_ShouldSaySo', async () => {
    await setup((ai) => ai.failWith('getAiSettings', new ApiFailure('offline')));
    expect(await screen.findByText(/Couldn't load the AI settings/)).toBeOnTheScreen();
  });
});
