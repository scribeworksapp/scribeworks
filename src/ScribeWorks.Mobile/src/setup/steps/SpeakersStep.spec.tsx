import { act, fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import { createFakeSpeakerSettings } from '../../core/speakers/fakeSpeakerSettings';
import { SpeakersSection } from '../../screens/settings/sections/SpeakersSection';
import { ServicesProvider } from '../../services/ServicesProvider';
import { ToastProvider } from '../../theme';
import { SpeakersStep } from './SpeakersStep';

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));

const toggle = () => screen.getByRole('switch', { name: 'Find speakers on this phone' });

function props(overrides: Partial<Parameters<typeof SpeakersStep>[0]> = {}) {
  return {
    mode: 'single' as const,
    next: jest.fn(),
    skip: jest.fn(),
    close: jest.fn(),
    ...overrides,
  };
}

describe('SpeakersStep', () => {
  it('SpeakersStepAndSettingsWriteTheSameSetting', async () => {
    const speakerSettings = createFakeSpeakerSettings();
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ speakerSettings }}>
          <SpeakersStep {...props()} />
        </ServicesProvider>
      </ToastProvider>,
    );

    await fireEvent.press(toggle());
    await waitFor(() => expect(speakerSettings.get().onPhone).toBe(false));

    // The Settings group draws the same section from the same store, so it shows the change.
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ speakerSettings }}>
          <SpeakersSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(
      screen.getAllByRole('switch', { name: 'Find speakers on this phone' }).at(-1),
    ).not.toBeChecked();

    // And the other way round: a change made in Settings reaches the open step.
    await act(async () => speakerSettings.set({ onPhone: true }));
    expect(screen.getAllByRole('switch', { name: 'Find speakers on this phone' })[0]).toBeChecked();
  });

  it('draws the optional frame with its heading, the section and both buttons', async () => {
    const p = props();
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ speakerSettings: createFakeSpeakerSettings() }}>
          <SpeakersStep {...p} />
        </ServicesProvider>
      </ToastProvider>,
    );

    expect(screen.getByText('Optional', { exact: true })).toBeOnTheScreen();
    expect(screen.getByRole('header', { name: 'Put your name on your lines?' })).toBeOnTheScreen();
    expect(screen.getByText('Voice profile')).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('button', { name: 'Done' }));
    expect(p.next).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByRole('button', { name: 'Skip' }));
    expect(p.skip).toHaveBeenCalledTimes(1);
    await fireEvent.press(screen.getByTestId('wizard-close'));
    expect(p.close).toHaveBeenCalledTimes(1);
  });
});
