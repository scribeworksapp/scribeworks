import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeUploadSettings } from '../../../core/upload/fakeUpload';
import { ServicesProvider } from '../../../services/ServicesProvider';
import { ToastProvider } from '../../../theme';
import { UploadStorageSection } from './UploadStorageSection';

describe('upload settings', () => {
  it('toggles persist', async () => {
    const uploadSettings = createFakeUploadSettings();
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ uploadSettings }}>
          <UploadStorageSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(uploadSettings.get()).toMatchObject({ uploadAudio: true, useMobileData: false });

    await fireEvent.press(screen.getByRole('switch', { name: 'Upload audio' }));
    await fireEvent.press(screen.getByRole('switch', { name: 'Use mobile data' }));
    await fireEvent.press(screen.getByText('Keep audio on phone'));
    await fireEvent.press(screen.getByText('90 days'));

    expect(uploadSettings.get()).toEqual({
      uploadAudio: false,
      useMobileData: true,
      keepAudioDays: 90,
    });
    expect(screen.getByText('90 days')).toBeOnTheScreen();
  });
});

describe('upload audio note', () => {
  it('says speakers need the audio', async () => {
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ uploadSettings: createFakeUploadSettings() }}>
          <UploadStorageSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(screen.getByText('Off: only text is sent; speakers need audio')).toBeOnTheScreen();
  });
});

describe('keep audio picker', () => {
  it('opens on press, marks the current option and closes on pick', async () => {
    const uploadSettings = createFakeUploadSettings();
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ uploadSettings }}>
          <UploadStorageSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    await fireEvent.press(screen.getByText('Keep audio on phone'));
    const options = screen.getAllByRole('radio');
    expect(options).toHaveLength(4);
    expect(screen.getByRole('radio', { name: '30 days', selected: true })).toBeOnTheScreen();
    await fireEvent.press(screen.getByRole('radio', { name: 'Forever' }));
    expect(screen.queryAllByRole('radio')).toHaveLength(0);
    expect(uploadSettings.get().keepAudioDays).toBe(0);
  });
});

describe('UploadSection', () => {
  it('UploadSection: Upload audio rolls back with a toast when the save fails', async () => {
    const uploadSettings = createFakeUploadSettings();
    jest.spyOn(uploadSettings, 'set').mockRejectedValue(new Error('disk full'));
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ uploadSettings }}>
          <UploadStorageSection />
        </ServicesProvider>
      </ToastProvider>,
    );

    await fireEvent.press(screen.getByRole('switch', { name: 'Upload audio' }));

    expect(await screen.findByText("Couldn't save that. Try again.")).toBeOnTheScreen();
    expect(screen.getByRole('switch', { name: 'Upload audio' })).toBeChecked();
  });
});
