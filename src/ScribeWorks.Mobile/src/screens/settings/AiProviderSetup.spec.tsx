import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  createFakeAdminSetupApi,
  type FakeAdminSetupApi,
} from '../../core/admin/fakeAdminSetupApi';
import { ServicesProvider } from '../../services/ServicesProvider';
import type { StepContext, WizardPrimary } from '../../settings/types';
import { ToastProvider } from '../../theme';
import { AiProviderSetup } from './AiProviderSetup';

async function setup(step?: StepContext) {
  const adminSetup = createFakeAdminSetupApi();
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ adminSetup }}>
        <AiProviderSetup step={step} />
      </ServicesProvider>
    </ToastProvider>,
  );
  return adminSetup;
}

const enterKey = (text = 'sk-or-v1-abc') =>
  fireEvent.changeText(screen.getByLabelText('OpenRouter key'), text);

describe('AI provider setup', () => {
  it('CheckKeySendsTheQuickSetupRequest', async () => {
    const adminSetup: FakeAdminSetupApi = await setup();
    await enterKey();
    await fireEvent.press(screen.getByText('Check key'));
    await waitFor(() =>
      expect(screen.getByText('Clean-up: Example clean-up model')).toBeOnTheScreen(),
    );
    expect(screen.getByText('Summary: Example summary model')).toBeOnTheScreen();
    expect(adminSetup.calls.at(-1)?.args[0]).toEqual({
      kind: 'openrouter',
      apiKey: 'sk-or-v1-abc',
      baseUrl: null,
      denyDataCollection: true,
    });
  });

  it('RefusedKeySaysSoUnderTheField', async () => {
    const adminSetup = await setup();
    adminSetup.failWith('quickAiSetup', 'key_refused');
    await enterKey('bad');
    await fireEvent.press(screen.getByText('Check key'));
    expect(await screen.findByText(/didn't accept that key/)).toBeOnTheScreen();
  });

  it('UnreachableServerSaysSoUnderTheAddress', async () => {
    const adminSetup = await setup();
    adminSetup.failWith('quickAiSetup', 'unreachable');
    await fireEvent.press(screen.getByLabelText('A model server you run'));
    await fireEvent.changeText(screen.getByLabelText('Server address'), 'http://nowhere:1');
    await fireEvent.press(screen.getByText('Check address'));
    expect(await screen.findByText(/Couldn't reach that address/)).toBeOnTheScreen();
  });

  it('NoModelsSaysSo', async () => {
    const adminSetup = await setup();
    adminSetup.failWith('quickAiSetup', 'no_models');
    await fireEvent.press(screen.getByLabelText('A model server you run'));
    await fireEvent.changeText(screen.getByLabelText('Server address'), 'http://host:1');
    await fireEvent.press(screen.getByText('Check address'));
    expect(await screen.findByText(/has no models yet/)).toBeOnTheScreen();
  });

  it('ModelServerAsksForAnAddress', async () => {
    const adminSetup = await setup();
    await fireEvent.press(screen.getByLabelText('A model server you run'));
    expect(screen.getByLabelText('Server address')).toBeOnTheScreen();
    expect(screen.queryByLabelText('OpenRouter key')).not.toBeOnTheScreen();
    await fireEvent.changeText(screen.getByLabelText('Server address'), 'http://host:11434');
    await fireEvent.press(screen.getByText('Check address'));
    await waitFor(() => expect(adminSetup.calls).toHaveLength(1));
    expect(adminSetup.calls[0].args[0]).toMatchObject({
      kind: 'local',
      apiKey: null,
      baseUrl: 'http://host:11434',
    });
  });

  it('InAStepCheckKeyIsTheFramesButton', async () => {
    const primaries: (WizardPrimary | null)[] = [];
    const step: StepContext = {
      mode: 'first',
      next: jest.fn(),
      setPrimary: (p) => primaries.push(p),
    };
    const adminSetup = await setup(step);
    expect(screen.queryByText('Check key')).not.toBeOnTheScreen();
    expect(primaries.at(-1)?.label).toBe('Check key');
    await enterKey();
    await act(async () => primaries.at(-1)?.onPress());
    expect(adminSetup.calls).toHaveLength(1);
    expect(primaries.at(-1)?.label).toBe('Next');
    primaries.at(-1)?.onPress();
    expect(step.next).toHaveBeenCalledTimes(1);
  });

  it('SetUpLaterMovesOn', async () => {
    const primaries: (WizardPrimary | null)[] = [];
    const step: StepContext = {
      mode: 'first',
      next: jest.fn(),
      setPrimary: (p) => primaries.push(p),
    };
    const adminSetup = await setup(step);
    await fireEvent.press(screen.getByLabelText('Set up later on the web'));
    expect(primaries.at(-1)?.label).toBe('Next');
    primaries.at(-1)?.onPress();
    expect(step.next).toHaveBeenCalledTimes(1);
    expect(adminSetup.calls).toHaveLength(0);
  });

  function stepContext() {
    const primaries: (WizardPrimary | null)[] = [];
    const step: StepContext = {
      mode: 'first',
      next: jest.fn(),
      setPrimary: (p) => primaries.push(p),
    };
    return { primaries, step };
  }

  it('ACheckedKeyCantBeChanged', async () => {
    const { primaries, step } = stepContext();
    const adminSetup = await setup(step);
    await enterKey();
    await act(async () => primaries.at(-1)?.onPress());
    expect(screen.queryByLabelText('OpenRouter key')).not.toBeOnTheScreen();
    expect(screen.queryByText('Paste')).not.toBeOnTheScreen();
    expect(screen.queryByLabelText("Only hosts that don't keep the text")).not.toBeOnTheScreen();
    await fireEvent.press(screen.getByLabelText('A model server you run'));
    expect(screen.queryByLabelText('Server address')).not.toBeOnTheScreen();
    expect(
      screen.getByLabelText('OpenRouter', { exact: true }).props.accessibilityState.checked,
    ).toBe(true);
    expect(primaries.at(-1)?.label).toBe('Next');
    expect(adminSetup.calls).toHaveLength(1);
  });

  it('ASavedProviderSaysWhereToChangeIt', async () => {
    await setup();
    await enterKey();
    await fireEvent.press(screen.getByText('Check key'));
    expect(
      await screen.findByText("Saved. You can change this in the web app's Settings."),
    ).toBeOnTheScreen();
  });

  it('AlreadySetUpMovesOn', async () => {
    const { primaries, step } = stepContext();
    const adminSetup = await setup(step);
    adminSetup.failWith('quickAiSetup', 'already_set_up');
    await enterKey();
    await act(async () => primaries.at(-1)?.onPress());
    expect(
      screen.getByText(
        "This server already has an AI provider. You can change it in the web app's Settings.",
      ),
    ).toBeOnTheScreen();
    expect(primaries.at(-1)?.label).toBe('Next');
    expect(screen.queryByLabelText('OpenRouter key')).not.toBeOnTheScreen();
  });
});
