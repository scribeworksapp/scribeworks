import { fireEvent, render, screen } from '@testing-library/react-native';
import { createFakeServerTranscriptionSettings } from '../../../core/transcription/fakeServerTranscriptionSettings';
import { fakeOptions, fakeOptionsOff } from '../../../core/transcription/fakeTranscriptionApi';
import type { TranscriptionOptions } from '../../../core/transcription/TranscriptionApi';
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
  it('says off keeps audio on the phone', async () => {
    await render(
      <ToastProvider>
        <ServicesProvider overrides={{ uploadSettings: createFakeUploadSettings() }}>
          <UploadStorageSection />
        </ServicesProvider>
      </ToastProvider>,
    );
    expect(screen.getByText('Off keeps audio on this phone; only text is sent')).toBeOnTheScreen();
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

const stepContext = { mode: 'first' as const, next: jest.fn(), setPrimary: jest.fn() };

async function renderSection(
  uploadSettings = createFakeUploadSettings(),
  step?: typeof stepContext,
) {
  await render(
    <ToastProvider>
      <ServicesProvider overrides={{ uploadSettings }}>
        <UploadStorageSection step={step} />
      </ServicesProvider>
    </ToastProvider>,
  );
  return uploadSettings;
}

describe('What leaves this phone row', () => {
  it('WhatLeavesRowOpensThePanel', async () => {
    await renderSection();
    expect(screen.queryByText('To your server')).toBeNull();

    await fireEvent.press(screen.getByText('What leaves this phone'));

    expect(await screen.findByText('To your server')).toBeOnTheScreen();
    expect(screen.getByText('Stays here')).toBeOnTheScreen();
    expect(screen.getByText(/Nothing is sent to ScribeWorks/)).toBeOnTheScreen();
  });

  it('StepLeavesOutTheWhatLeavesRow', async () => {
    await renderSection(undefined, stepContext);

    expect(screen.queryByText('What leaves this phone')).toBeNull();
    expect(screen.getByText('Upload audio')).toBeOnTheScreen();
    expect(screen.getByText('So you can play it on the web')).toBeOnTheScreen();
  });
});

describe('Upload audio note', () => {
  const note = 'On for every recording while server transcription is on';
  const renderWith = (
    on: boolean,
    options: TranscriptionOptions | null,
    uploadSettings = createFakeUploadSettings(),
  ) =>
    render(
      <ToastProvider>
        <ServicesProvider
          overrides={{
            uploadSettings,
            serverTranscriptionSettings: createFakeServerTranscriptionSettings({ on }),
            transcriptionOptions: {
              get: () => options,
              ready: async () => undefined,
              subscribe: () => () => undefined,
              refresh: async () => undefined,
            },
          }}
        >
          <UploadStorageSection />
        </ServicesProvider>
      </ToastProvider>,
    );

  it('UploadAudioNote_ServerTranscribes_SaysAudioIsSentAnyway', async () => {
    await renderWith(true, fakeOptions);
    expect(screen.getByText(note)).toBeOnTheScreen();
  });

  it('UploadAudio_ServerTranscribes_IsOnAndLockedAndKeepsTheOwnSetting', async () => {
    const uploadSettings = createFakeUploadSettings();
    await uploadSettings.set({ uploadAudio: false });
    await renderWith(true, fakeOptions, uploadSettings);
    const toggle = screen.getByRole('switch', { name: 'Upload audio' });
    expect(toggle).toBeChecked();
    expect(toggle).toBeDisabled();
    expect(toggle).toHaveProp('accessibilityHint', note);
    expect(uploadSettings.get().uploadAudio).toBe(false);
  });

  it('UploadAudioNote_ServerOffOrNotOffered_KeepsTheUsualNote', async () => {
    await renderWith(false, fakeOptions);
    expect(screen.getByRole('switch', { name: 'Upload audio' })).toBeEnabled();
    expect(screen.getByText('Off keeps audio on this phone; only text is sent')).toBeOnTheScreen();
  });

  it('UploadAudioNote_OnButNotOffered_KeepsTheUsualNote', async () => {
    await renderWith(true, fakeOptionsOff);
    expect(screen.getByText('Off keeps audio on this phone; only text is sent')).toBeOnTheScreen();
    expect(screen.queryByText(note)).toBeNull();
  });
});
