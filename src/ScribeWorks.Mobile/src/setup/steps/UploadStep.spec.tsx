import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react-native';
import type { ReactNode } from 'react';
import { createFakeImproveTranscription } from '../../core/account/fakeImproveTranscription';
import { createFakeUploadSettings } from '../../core/upload/fakeUpload';
import { ServicesProvider } from '../../services/ServicesProvider';
import { useProcessingSummary } from '../../settings/summaries/processing';
import { ToastProvider } from '../../theme';
import { UploadStorageSection } from '../../screens/settings/sections/UploadStorageSection';
import { wizardTestIds } from '../WizardFrame';
import { UploadStep } from './UploadStep';

function setup(
  uploadSettings = createFakeUploadSettings(),
  improveTranscription = createFakeImproveTranscription(),
) {
  const props = { mode: 'first' as const, next: jest.fn(), skip: jest.fn(), close: jest.fn() };
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ToastProvider>
      <ServicesProvider overrides={{ uploadSettings, improveTranscription }}>
        {children}
      </ServicesProvider>
    </ToastProvider>
  );
  return { uploadSettings, props, wrapper };
}

describe('UploadStep', () => {
  it('draws the panel, the three rows and no What leaves row, and Next and Skip go to the flow', async () => {
    const { props, wrapper } = setup();
    await render(<UploadStep {...props} progress={{ index: 3, count: 5 }} />, { wrapper });

    expect(screen.getByText('What leaves this phone')).toBeOnTheScreen();
    expect(screen.getByText('To your server')).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Upload audio' })).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Use mobile data' })).toBeOnTheScreen();
    expect(screen.getByText('Keep audio on phone')).toBeOnTheScreen();
    expect(screen.getAllByText('What leaves this phone')).toHaveLength(1);

    await fireEvent.press(screen.getByTestId(wizardTestIds.primary));
    await fireEvent.press(screen.getByTestId(wizardTestIds.secondary));
    expect(props.next).toHaveBeenCalledTimes(1);
    expect(props.skip).toHaveBeenCalledTimes(1);
  });

  it('SetupUploadStep_ShowsSameRow', async () => {
    const improveTranscription = createFakeImproveTranscription({ joined: true });
    const { props, wrapper } = setup(createFakeUploadSettings(), improveTranscription);
    const step = await render(<UploadStep {...props} />, { wrapper });

    const inStep = await screen.findByRole('switch', { name: 'Help improve transcription' });
    expect(inStep).toBeChecked();
    expect(screen.getByText('On for your account. Correct words on the web')).toBeOnTheScreen();

    await step.unmount();
    await render(<UploadStorageSection />, { wrapper });
    expect(await screen.findByRole('switch', { name: 'Help improve transcription' })).toBeChecked();
  });

  it('UploadStepAndSettingsWriteTheSameUploadAudioSetting', async () => {
    const { uploadSettings, props, wrapper } = setup();
    const step = await render(<UploadStep {...props} />, { wrapper });

    await fireEvent.press(screen.getByRole('switch', { name: 'Upload audio' }));
    await waitFor(() => expect(uploadSettings.get().uploadAudio).toBe(false));

    await step.unmount();
    await render(<UploadStorageSection />, { wrapper });
    expect(screen.getByRole('switch', { name: 'Upload audio' })).not.toBeChecked();

    await fireEvent.press(screen.getByRole('switch', { name: 'Upload audio' }));
    await waitFor(() => expect(uploadSettings.get().uploadAudio).toBe(true));
    await step.unmount();
    await render(<UploadStep {...props} />, { wrapper });
    expect(screen.getByRole('switch', { name: 'Upload audio' })).toBeChecked();
  });

  it('KeepAudioPickedInTheStepShowsInSettings', async () => {
    const { uploadSettings, props, wrapper } = setup();
    const step = await render(<UploadStep {...props} />, { wrapper });

    await fireEvent.press(screen.getByText('Keep audio on phone'));
    await fireEvent.press(screen.getByRole('radio', { name: '7 days' }));
    await waitFor(() => expect(uploadSettings.get().keepAudioDays).toBe(7));

    await step.unmount();
    await render(<UploadStorageSection />, { wrapper });
    expect(screen.getByText('7 days')).toBeOnTheScreen();
  });

  it('ProcessingSummaryFollowsUploadSettings', async () => {
    const { uploadSettings, props, wrapper } = setup();
    const { result } = await renderHook(() => useProcessingSummary(), { wrapper });
    expect(result.current).toEqual({ text: 'Right away · audio on Wi-Fi', needsAction: false });

    await render(<UploadStep {...props} />, { wrapper });
    await fireEvent.press(screen.getByRole('switch', { name: 'Use mobile data' }));
    await waitFor(() => expect(result.current.text).toBe('Right away · audio on mobile data'));

    await fireEvent.press(screen.getByRole('switch', { name: 'Upload audio' }));
    await waitFor(() => expect(result.current.text).toBe('Right away · text only'));
    expect(uploadSettings.get().uploadAudio).toBe(false);
  });
});
