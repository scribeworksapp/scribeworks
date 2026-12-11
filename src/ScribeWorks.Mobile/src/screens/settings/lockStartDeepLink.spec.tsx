import LockScreenStart from '../../../app/lock-screen-start';
import { renderRouter, screen } from 'expo-router/testing-library';
import { ToastProvider } from '../../theme';
import { screenTestIds } from '../screenTestIds';

describe('lock-screen start deep link', () => {
  it('DeepLink_LockScreenStart_OpensSetup', async () => {
    // The root layout mounts the toast provider (FeedbackRoot); a route rendered alone needs its own.
    await renderRouter(
      {
        'lock-screen-start': () => (
          <ToastProvider>
            <LockScreenStart />
          </ToastProvider>
        ),
      },
      { initialUrl: '/lock-screen-start' },
    );
    expect(await screen.findByTestId(screenTestIds.lockStart)).toBeOnTheScreen();
    expect(await screen.findByText('The phone stays locked')).toBeOnTheScreen();
    expect(screen.getByText(/Anyone holding your phone can start a recording/)).toBeOnTheScreen();
  });
});
