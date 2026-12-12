import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  createFakeLockStartSetup,
  type FakeLockStartSetup,
} from '../../core/recorder/fakeLockStartSetup';
import type { LockStartReadiness } from '../../core/recorder/LockStartSetup';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { ButtonsScreen } from './ButtonsScreen';

const mockPush = jest.fn();
jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useRouter: () => ({ push: mockPush }),
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
  };
});

const switchLabel = 'Show Record in the app list';

async function show(start: Partial<LockStartReadiness> = {}): Promise<FakeLockStartSetup> {
  const lockStart = createFakeLockStartSetup(start);
  await render(
    <ServicesProvider overrides={{ lockStart }}>
      <ToastProvider>
        <ButtonsScreen />
      </ToastProvider>
    </ServicesProvider>,
  );
  await screen.findAllByText(/^ON THIS |^ACTION BUTTON|^BACK TAP/);
  return lockStart;
}

describe('ButtonsScreen', () => {
  beforeEach(() => mockPush.mockClear());

  it('Galaxy_SwitchOn_CallsSetRecordEntry', async () => {
    const lockStart = await show({ maker: 'samsung', recordEntry: false });
    await fireEvent.press(screen.getByLabelText(switchLabel));
    expect(lockStart.calls.setRecordEntry).toEqual([true]);
    await waitFor(() => expect(screen.getByLabelText(switchLabel)).toBeChecked());
  });

  it('Galaxy_SwitchOff_ShowsTheSideKeyWarning', async () => {
    await show({ maker: 'samsung', recordEntry: true });
    expect(screen.queryByText(/Record is no longer in the app list/)).toBeNull();
    await fireEvent.press(screen.getByLabelText(switchLabel));
    expect(
      await screen.findByText(
        'Record is no longer in the app list. Your side key goes back to Samsung’s setting, usually Quick launch camera. Pick another app in Settings › Side button if you want.',
      ),
    ).toBeOnTheScreen();
  });

  it('Pixel_SwitchOff_ShowsTheGenericWarning', async () => {
    await show({ maker: 'google', recordEntry: true });
    await fireEvent.press(screen.getByLabelText(switchLabel));
    expect(
      await screen.findByText(
        'Record is no longer in the app list. A shortcut that opened it has nothing to open now.',
      ),
    ).toBeOnTheScreen();
    expect(screen.queryByText(/side key goes back/)).toBeNull();
  });

  it('Galaxy_ShowsSideKeyFirstAndFoldsOtherPhones', async () => {
    await show({ maker: 'samsung' });
    expect(screen.getByText('ON THIS GALAXY')).toBeOnTheScreen();
    expect(screen.getByText('Side key, double press')).toBeOnTheScreen();
    expect(screen.getByText(/Side button/)).toBeOnTheScreen();
    expect(screen.getByText(/Open app/)).toBeOnTheScreen();
    expect(screen.getAllByText(/Pick Record\./)).toHaveLength(1);
    expect(screen.getByText('OTHER PHONES')).toBeOnTheScreen();
    expect(screen.getByText('Pixel · Quick Tap')).toBeOnTheScreen();
    expect(screen.queryByText(/Quick Tap to start actions/)).toBeNull();
    await fireEvent.press(screen.getByText('Pixel · Quick Tap'));
    expect(screen.getByText(/Quick Tap to start actions/)).toBeOnTheScreen();
  });

  it('ButtonsScreen: each guide row opens its steps', async () => {
    await show({ maker: 'samsung' });
    for (const title of [
      'Pixel · Quick Tap',
      'Motorola · Quick Launch',
      'Nothing · Essential Key',
    ]) {
      await fireEvent.press(screen.getByText(title));
      expect(screen.getByLabelText(title)).toBeExpanded();
    }
  });

  it('Galaxy_FoldedRow_FoldsAgainOnSecondPress', async () => {
    await show({ maker: 'samsung' });
    await fireEvent.press(screen.getByText('Pixel · Quick Tap'));
    expect(screen.getByText(/Quick Tap to start actions/)).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Pixel · Quick Tap'));
    expect(screen.queryByText(/Quick Tap to start actions/)).toBeNull();
  });

  it('UnknownMaker_ShowsGenericStepsFirst', async () => {
    await show({ maker: 'other' });
    expect(screen.getByText('ON THIS PHONE')).toBeOnTheScreen();
    expect(screen.getByText(/If your phone has a button or gesture/)).toBeOnTheScreen();
    expect(screen.queryByText('Other Android phones')).toBeNull();
  });

  it('Android_OpenSettings_CallsOpenButtonSettings', async () => {
    const lockStart = await show({ maker: 'samsung' });
    await fireEvent.press(screen.getByText('Open Settings'));
    expect(lockStart.calls.openButtonSettings).toBe(1);
  });

  it('Android_OpenSettingsFails_StepsStayOnScreen', async () => {
    const lockStart = await show({ maker: 'samsung' });
    lockStart.failNext('openButtonSettings', new Error('no settings'));
    await fireEvent.press(screen.getByText('Open Settings'));
    await waitFor(() => expect(lockStart.calls.openButtonSettings).toBe(1));
    expect(screen.getByText('Side key, double press')).toBeOnTheScreen();
    expect(screen.getByText(/Advanced features/)).toBeOnTheScreen();
    expect(screen.getAllByText(/Pick Record\./)).toHaveLength(1);
    expect(screen.getByText('Open Settings')).toBeOnTheScreen();
  });

  it('Galaxy_SwitchFails_ShowsTheRealState', async () => {
    const lockStart = await show({ maker: 'samsung', recordEntry: false });
    lockStart.failNext('setRecordEntry', new Error('native failed'));
    // The phone really has Record on, whatever the person just tried; only a reload can show that.
    lockStart.setReadiness({ ...(await lockStart.readiness()), recordEntry: true });
    await fireEvent.press(screen.getByLabelText(switchLabel));
    await waitFor(() => expect(lockStart.calls.setRecordEntry).toEqual([true]));
    await waitFor(() => expect(screen.getByLabelText(switchLabel)).toBeChecked());
    expect(screen.queryByText(/Record is no longer in the app list/)).toBeNull();
  });

  it('Android_NotificationsOff_ShowsFinishTheChecksFirst', async () => {
    await show({ maker: 'samsung', mic: 'allowed', cards: false });
    expect(screen.getByText('Finish the checks on Lock screen start first')).toBeOnTheScreen();
  });

  it('Android_NotReady_ShowsFinishTheChecksFirst', async () => {
    await show({ maker: 'samsung', mic: 'denied', cards: true });
    await fireEvent.press(screen.getByText('Finish the checks on Lock screen start first'));
    expect(mockPush).toHaveBeenCalledWith('/lock-screen-start');
  });

  it('Android_Ready_HidesFinishTheChecksFirst', async () => {
    await show({ maker: 'samsung' });
    expect(screen.queryByText('Finish the checks on Lock screen start first')).toBeNull();
  });

  it('Iphone_WithActionButton_ShowsActionButtonAndBackTap', async () => {
    await show({ platform: 'ios', actionButton: true });
    expect(screen.getByText('ACTION BUTTON')).toBeOnTheScreen();
    expect(screen.getByText('Above the volume buttons')).toBeOnTheScreen();
    expect(screen.getByText('BACK TAP')).toBeOnTheScreen();
    expect(screen.getByText(/We haven't checked Back Tap/)).toBeOnTheScreen();
    expect(screen.queryByText('Open Settings')).toBeNull();
  });

  it('Iphone_WithoutActionButton_ShowsOneLineAndBackTap', async () => {
    await show({ platform: 'ios', actionButton: false });
    expect(
      screen.getByText('This iPhone has no Action button. Back Tap works on any iPhone.'),
    ).toBeOnTheScreen();
    expect(screen.queryByText('ACTION BUTTON')).toBeNull();
    expect(screen.getByText('BACK TAP')).toBeOnTheScreen();
  });
});
