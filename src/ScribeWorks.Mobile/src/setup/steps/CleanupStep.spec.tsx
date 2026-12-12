import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeRecordingsApi } from '../../core/upload/fakeUpload';
import { CleanupSection } from '../../screens/settings/sections/CleanupSection';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { CleanupStep } from './CleanupStep';

function props(overrides: Partial<Parameters<typeof CleanupStep>[0]> = {}) {
  return {
    mode: 'single' as const,
    next: jest.fn(),
    skip: jest.fn(),
    close: jest.fn(),
    ...overrides,
  };
}

const wrap = (api: ReturnType<typeof createFakeRecordingsApi>, node: React.ReactNode) => (
  <ToastProvider>
    <ServicesProvider overrides={{ api }}>{node}</ServicesProvider>
  </ToastProvider>
);

describe('CleanupStep', () => {
  it('CleanupStepAndSettingsWriteTheSameMode', async () => {
    const api = createFakeRecordingsApi();
    const put = jest.spyOn(api, 'putCleanupSettings');
    await render(wrap(api, <CleanupStep {...props()} />));

    await fireEvent.press(await screen.findByText('Default mode'));
    await fireEvent.press(screen.getByRole('radio', { name: 'Polished' }));
    await waitFor(() => expect(put).toHaveBeenCalledWith({ defaultMode: 'polished' }));

    // The Settings group draws the same section over the same server settings, so it shows the saved mode.
    await render(wrap(api, <CleanupSection />));
    await waitFor(() => expect(screen.getAllByText('Polished').length).toBeGreaterThan(0));
    expect((await api.getCleanupSettings()).defaultMode).toBe('polished');

    // And the other way round: a mode saved from Settings is what a new step reads.
    await act(async () => {
      await api.putCleanupSettings({ defaultMode: 'verbatim' });
    });
    await render(wrap(api, <CleanupStep {...props()} />));
    expect((await screen.findAllByText('Verbatim')).length).toBeGreaterThan(0);
  });

  it('CleanupStepShowsTheBeforeAndAfter', async () => {
    const p = props();
    await render(wrap(createFakeRecordingsApi(), <CleanupStep {...p} />));

    expect(screen.getByText('Optional', { exact: true })).toBeOnTheScreen();
    expect(
      screen.getByRole('header', { name: 'Tidy transcripts after upload?' }),
    ).toBeOnTheScreen();
    expect(screen.getByText('AS SPOKEN')).toBeOnTheScreen();
    expect(screen.getByText('LIGHT CLEAN-UP')).toBeOnTheScreen();
    expect(
      screen.getByText('so um we we need to ship the, the beta by Friday I think, yeah'),
    ).toBeOnTheScreen();
    expect(screen.getByText('We need to ship the beta by Friday, I think.')).toBeOnTheScreen();
    expect(
      screen.getByText(
        "Runs on your server with your admin's AI model. The words as spoken are always kept.",
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText('CLEAN-UP · ON YOUR SERVER')).toBeOnTheScreen();

    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(p.next).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Skip' }));
    expect(p.skip).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('wizard-close'));
    expect(p.close).toHaveBeenCalledTimes(1);
  });
});
