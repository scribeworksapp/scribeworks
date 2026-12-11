import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import {
  createFakeLockStartSetup,
  type FakeLockStartSetup,
} from '../../core/recorder/fakeLockStartSetup';
import type { LockStartReadiness } from '../../core/recorder/LockStartSetup';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { LockStartScreen } from './LockStartScreen';

const mockPush = jest.fn();

beforeEach(() => mockPush.mockClear());

jest.mock('expo-router', () => {
  const { useEffect } = jest.requireActual('react');
  return {
    useFocusEffect: (effect: () => void | (() => void)) => useEffect(effect, [effect]),
    useRouter: () => ({ push: mockPush }),
  };
});

async function show(start: Partial<LockStartReadiness> = {}): Promise<FakeLockStartSetup> {
  const lockStart = createFakeLockStartSetup(start);
  await render(
    <ServicesProvider overrides={{ lockStart }}>
      <ToastProvider>
        <LockStartScreen />
      </ToastProvider>
    </ServicesProvider>,
  );
  await screen.findByText('The phone stays locked');
  return lockStart;
}

describe('LockStartScreen', () => {
  it('LockStartScreen_Toggle_CallsSetEnabled', async () => {
    const lockStart = await show({ enabled: false });
    await fireEvent.press(screen.getByLabelText('Start recording from the lock screen'));
    expect(lockStart.calls.setEnabled).toEqual([true]);
    await waitFor(() =>
      expect(screen.getByLabelText('Start recording from the lock screen')).toBeChecked(),
    );
  });

  it('LockStartScreen: turning it on rolls back with a toast when it fails', async () => {
    const lockStart = await show({ enabled: false });
    lockStart.setEnabled = () => Promise.reject(new Error('native failed'));
    await fireEvent.press(screen.getByLabelText('Start recording from the lock screen'));
    expect(await screen.findByText("Couldn't change this. Try again.")).toBeOnTheScreen();
    expect(screen.getByLabelText('Start recording from the lock screen')).not.toBeChecked();
  });

  it('LockStartScreen_MicNotAllowed_AllowCallsRequestMic', async () => {
    const lockStart = await show({ mic: 'ask' });
    await fireEvent.press(screen.getByText('Allow'));
    expect(lockStart.calls.requestMic).toBe(1);
  });

  it('LockStartScreen_MicDenied_AllowCallsRequestMic', async () => {
    const lockStart = await show({ mic: 'denied' });
    await fireEvent.press(screen.getByText('Allow'));
    expect(lockStart.calls.requestMic).toBe(1);
  });

  it('LockStartScreen_CardsOff_TurnOnCallsRequestCards', async () => {
    const lockStart = await show({ cards: false });
    await fireEvent.press(screen.getByText('Turn on'));
    expect(lockStart.calls.requestCards).toBe(1);
  });

  it('LockStartScreen_AndroidTileNotAdded_AddTileCallsRequestAddTile_ThenShowsAdded', async () => {
    const lockStart = await show({ tileAdded: false });
    await fireEvent.press(screen.getByText('Add tile'));
    expect(lockStart.calls.requestAddTile).toBe(1);
    expect(await screen.findByText('Added')).toBeOnTheScreen();
    expect(screen.queryByText('Add tile')).toBeNull();
  });

  it('LockStartScreen_AddTileNotAdded_ShowsNotInQuickSettingsYet', async () => {
    const lockStart = await show({ tileAdded: false });
    let requested = 0;
    lockStart.requestAddTile = async () => {
      requested++;
      return 'notAdded';
    };
    await fireEvent.press(screen.getByText('Add tile'));
    expect(requested).toBe(1);
    expect(await screen.findByText('Not in Quick Settings yet')).toBeOnTheScreen();
    expect(screen.getByText('Add tile')).toBeOnTheScreen();
  });

  it('LockStartScreen_AndroidUnsupported_ShowsManualHint', async () => {
    const lockStart = await show({ tileAdded: false });
    lockStart.requestAddTile = async () => 'unsupported';
    await fireEvent.press(screen.getByText('Add tile'));
    expect(await screen.findByText('Add it from the Quick Settings edit screen')).toBeOnTheScreen();
    expect(screen.queryByText('Add tile')).toBeNull();
  });

  it('LockStartScreen_Iphone_ShowsStepsNoTileRow', async () => {
    await show({ platform: 'ios', tileAdded: null });
    expect(screen.getByText('PUT IT ON YOUR LOCK SCREEN')).toBeOnTheScreen();
    expect(screen.getByText('Siri')).toBeOnTheScreen();
    expect(screen.queryByText('Record tile')).toBeNull();
    expect(screen.queryByText('Add tile')).toBeNull();
  });

  it('Android_ButtonsRow_ShowsOffAndOpensTheGuide', async () => {
    await show({ recordEntry: false });
    expect(screen.getByText('Side key and Quick Tap')).toBeOnTheScreen();
    expect(screen.getByText('Start with a button on your phone')).toBeOnTheScreen();
    expect(screen.getByText('Off')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Side key and Quick Tap'));
    expect(mockPush).toHaveBeenCalledWith('/buttons-and-shortcuts');
  });

  it('Android_ButtonsRow_ShowsOnWhenRecordIsInTheAppList', async () => {
    await show({ recordEntry: true });
    expect(screen.getByText('On')).toBeOnTheScreen();
  });

  it('Iphone_ActionButtonRow_OpensTheGuide', async () => {
    await show({ platform: 'ios', tileAdded: null });
    expect(screen.getByText('Action button and Back Tap')).toBeOnTheScreen();
    expect(screen.getByText('Start with a button on your iPhone')).toBeOnTheScreen();
    await fireEvent.press(screen.getByText('Action button and Back Tap'));
    expect(mockPush).toHaveBeenCalledWith('/buttons-and-shortcuts');
  });

  it('LockStartScreen_ShowsRiskLine', async () => {
    await show();
    expect(
      screen.getByText(
        'Anyone holding your phone can start a recording. The green mic dot and the recording notification always show. Stopping always saves.',
      ),
    ).toBeOnTheScreen();
  });
});
