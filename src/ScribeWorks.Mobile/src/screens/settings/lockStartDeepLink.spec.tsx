import { renderRouter, screen } from 'expo-router/testing-library';
import LockScreenStart from '../../../app/lock-screen-start';
import { screenTestIds } from '../screenTestIds';

describe('lock-screen start deep link', () => {
  it('DeepLink_LockScreenStart_OpensSetup', async () => {
    await renderRouter(
      { 'lock-screen-start': LockScreenStart },
      { initialUrl: '/lock-screen-start' },
    );
    expect(await screen.findByTestId(screenTestIds.lockStart)).toBeOnTheScreen();
    expect(await screen.findByText('The phone stays locked')).toBeOnTheScreen();
    expect(screen.getByText(/Anyone holding your phone can start a recording/)).toBeOnTheScreen();
  });
});
