import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeLockedSync } from '../../core/lockedSync/fakeLockedSync';
import { createFakeLockedSyncSettings } from '../../core/lockedSync/fakeLockedSyncSettings';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { WhenItRunsSection } from '../../screens/settings/sections/WhenItRunsSection';
import { WhenItRunsStep } from './WhenItRunsStep';

function setup() {
  const lockedSyncSettings = createFakeLockedSyncSettings();
  const lockedSync = createFakeLockedSync();
  const props = { mode: 'again' as const, next: jest.fn(), skip: jest.fn(), close: jest.fn() };
  const wrap = (ui: React.ReactElement) => (
    <ToastProvider>
      <ServicesProvider overrides={{ lockedSyncSettings, lockedSync }}>{ui}</ServicesProvider>
    </ToastProvider>
  );
  return { lockedSyncSettings, props, wrap };
}

describe('WhenItRunsStep', () => {
  it('draws the optional frame with the section, Skip and Done', async () => {
    const t = setup();
    await render(t.wrap(<WhenItRunsStep {...t.props} />));
    expect(screen.getByText('WHEN IT RUNS')).toBeOnTheScreen();
    expect(screen.getByText('When should transcribing run?')).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Only while charging' })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(t.props.next).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Skip' }));
    expect(t.props.skip).toHaveBeenCalledTimes(1);
  });

  it('WhenItRunsStepAndSettingsWriteTheSameChargingSetting', async () => {
    const t = setup();
    await render(
      t.wrap(
        <>
          <WhenItRunsStep {...t.props} />
          <WhenItRunsSection />
        </>,
      ),
    );
    const [inStep, inSettings] = screen.getAllByRole('switch', { name: 'Only while charging' });
    await fireEvent.press(inStep);
    expect(t.lockedSyncSettings.get().onlyWhileCharging).toBe(true);
    expect(inSettings).toBeChecked();
    await fireEvent.press(inSettings);
    expect(t.lockedSyncSettings.get().onlyWhileCharging).toBe(false);
    expect(inStep).not.toBeChecked();
  });
});
