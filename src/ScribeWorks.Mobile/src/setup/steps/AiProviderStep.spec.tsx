import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeAdminSetupApi } from '../../core/admin/fakeAdminSetupApi';
import { createFakeAiApi } from '../../core/ai/fakeAiApi';
import { AiServerSection } from '../../screens/settings/sections/AiServerSection';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { wizardTestIds } from '../WizardFrame';
import { AiProviderStep } from './AiProviderStep';

const props = { mode: 'first' as const, next: jest.fn(), skip: jest.fn(), close: jest.fn() };

async function renderStep() {
  const adminSetup = createFakeAdminSetupApi();
  const ai = createFakeAiApi();
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ adminSetup, ai }}>
        <AiProviderStep {...props} />
      </ServicesProvider>
    </ToastProvider>,
  );
  return adminSetup;
}

describe('AiProviderStep', () => {
  beforeEach(() => jest.clearAllMocks());

  it('InAStepCheckKeyIsTheFramesButton', async () => {
    const adminSetup = await renderStep();
    expect(screen.getByText('Where should clean-up and summaries run?')).toBeOnTheScreen();
    await fireEvent.changeText(await screen.findByLabelText('OpenRouter key'), 'sk-or-v1-x');
    await fireEvent.press(screen.getByTestId(wizardTestIds.primary));
    await waitFor(() => expect(adminSetup.calls.at(-1)?.method).toBe('quickAiSetup'));
    await screen.findByText('Clean-up: Example clean-up model');
    await fireEvent.press(screen.getByTestId(wizardTestIds.primary));
    expect(props.next).toHaveBeenCalledTimes(1);
  });

  it('SkipSkips', async () => {
    await renderStep();
    await fireEvent.press(screen.getByTestId(wizardTestIds.secondary));
    expect(props.skip).toHaveBeenCalledTimes(1);
  });

  it('StepAndSettingsShowTheSameSetup', async () => {
    const options = () => screen.getAllByRole('radio').map((r) => r.props.accessibilityLabel);
    const overrides = { adminSetup: createFakeAdminSetupApi(), ai: createFakeAiApi() };
    const settings = await render(
      <ToastProvider>
        <ServicesProvider overrides={overrides}>
          <AiServerSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    await screen.findByTestId('ai-provider-setup');
    const inSettings = options();
    await settings.unmount();

    await renderStep();
    await screen.findByTestId('ai-provider-setup');
    expect(options()).toEqual(inSettings);
    expect(inSettings).toHaveLength(3);
  });
});
